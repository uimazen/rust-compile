use crate::models::{ControllerInputPayload, ControllerKind, ControllerStatusPayload};
use crate::state::SharedState;
use gilrs::{Axis, Button, Event, EventType, Gilrs};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

fn detect_controller_kind(vendor_id: Option<u16>, name: &str) -> ControllerKind {
    match vendor_id {
        Some(0x054C) => ControllerKind::Dualsense,
        Some(0x057E) => ControllerKind::Switch,
        Some(0x045E) => ControllerKind::Xbox,
        _ => {
            let lower = name.to_ascii_lowercase();
            if lower.contains("dualsense") || lower.contains("dualshock") || lower.contains("sony") || lower.contains("playstation") {
                ControllerKind::Dualsense
            } else if lower.contains("switch") || lower.contains("pro controller") || lower.contains("nintendo") || lower.contains("joy-con") {
                ControllerKind::Switch
            } else {
                ControllerKind::Xbox
            }
        }
    }
}

fn map_button_to_action(button: Button) -> Option<&'static str> {
    match button {
        Button::DPadLeft => Some("nav_left"),
        Button::DPadRight => Some("nav_right"),
        Button::DPadUp => Some("nav_up"),
        Button::DPadDown => Some("nav_down"),
        Button::South => Some("confirm"),
        Button::East => Some("back"),
        Button::West => Some("details"),
        Button::North => Some("favorite"),
        Button::LeftTrigger => Some("tab_prev"),
        Button::RightTrigger => Some("tab_next"),
        Button::Start => Some("options"),
        Button::Select => Some("customize"),
        Button::Mode => Some("guide"),
        _ => None,
    }
}

pub fn spawn_gamepad_daemon(app: AppHandle, state: SharedState) {
    std::thread::spawn(move || {
        let mut gilrs = match Gilrs::new() {
            Ok(g) => g,
            Err(err) => {
                eprintln!("[Vespera Input] Gamepad subsystem unavailable: {err}");
                return;
            }
        };

        let mut active_kind = ControllerKind::Keyboard;
        let mut last_axis_fire = Instant::now();
        let mut stick_x: f32 = 0.0;
        let mut stick_y: f32 = 0.0;

        if let Some((_, gp)) = gilrs.gamepads().find(|(_, gp)| gp.is_connected()) {
            active_kind = detect_controller_kind(gp.vendor_id(), gp.name());
            let status = ControllerStatusPayload {
                kind: active_kind,
                name: Some(gp.name().to_string()),
                connected: true,
            };
            if let Ok(mut guard) = state.try_write() {
                guard.controller = status.clone();
            }
            let _ = app.emit("controller-status", status);
        }

        loop {
            while let Some(Event { id, event, .. }) = gilrs.next_event() {
                let gp = gilrs.gamepad(id);
                let kind = detect_controller_kind(gp.vendor_id(), gp.name());

                match event {
                    EventType::Connected => {
                        active_kind = kind;
                        let status = ControllerStatusPayload {
                            kind,
                            name: Some(gp.name().to_string()),
                            connected: true,
                        };
                        if let Ok(mut guard) = state.try_write() {
                            guard.controller = status.clone();
                        }
                        let _ = app.emit("controller-status", status);
                    }
                    EventType::Disconnected => {
                        let next_connected = gilrs.gamepads().find(|(_, g)| g.is_connected());
                        let status = match next_connected {
                            Some((_, other)) => {
                                let k = detect_controller_kind(other.vendor_id(), other.name());
                                active_kind = k;
                                ControllerStatusPayload {
                                    kind: k,
                                    name: Some(other.name().to_string()),
                                    connected: true,
                                }
                            }
                            None => {
                                active_kind = ControllerKind::Keyboard;
                                ControllerStatusPayload {
                                    kind: ControllerKind::Keyboard,
                                    name: None,
                                    connected: false,
                                }
                            }
                        };
                        if let Ok(mut guard) = state.try_write() {
                            guard.controller = status.clone();
                        }
                        let _ = app.emit("controller-status", status);
                    }
                    EventType::ButtonPressed(button, _) => {
                        active_kind = kind;
                        let focused = app
                            .get_webview_window("main")
                            .and_then(|w| w.is_focused().ok())
                            .unwrap_or(false);
                        if focused {
                            if let Some(action) = map_button_to_action(button) {
                                let _ = app.emit(
                                    "controller-input",
                                    ControllerInputPayload {
                                        action: action.to_string(),
                                        kind,
                                    },
                                );
                            }
                        }
                    }
                    EventType::AxisChanged(Axis::LeftStickX, val, _) => {
                        active_kind = kind;
                        stick_x = val;
                    }
                    EventType::AxisChanged(Axis::LeftStickY, val, _) => {
                        active_kind = kind;
                        stick_y = val;
                    }
                    _ => {}
                }
            }

            if stick_x.abs() > 0.58 || stick_y.abs() > 0.58 {
                if last_axis_fire.elapsed() >= Duration::from_millis(185) {
                    let focused = app
                        .get_webview_window("main")
                        .and_then(|w| w.is_focused().ok())
                        .unwrap_or(false);
                    if focused {
                        let action = if stick_x.abs() >= stick_y.abs() {
                            if stick_x < 0.0 { "nav_left" } else { "nav_right" }
                        } else if stick_y > 0.0 {
                            "nav_up"
                        } else {
                            "nav_down"
                        };
                        let _ = app.emit(
                            "controller-input",
                            ControllerInputPayload {
                                action: action.to_string(),
                                kind: active_kind,
                            },
                        );
                        last_axis_fire = Instant::now();
                    }
                }
            }

            std::thread::sleep(Duration::from_millis(8));
        }
    });
}