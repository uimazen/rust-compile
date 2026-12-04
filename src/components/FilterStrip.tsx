import { Search, X } from "lucide-react";
import type { ControllerKind, SourceFilter } from "../types";
import { ControllerGlyph } from "./ControllerGlyphs";

interface FilterStripProps {
  activeFilter: SourceFilter;
  onChangeFilter: (filter: SourceFilter) => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  searchOpen: boolean;
  onToggleSearch: (open: boolean) => void;
  controllerKind: ControllerKind;
  counts: Record<SourceFilter, number>;
}

const FILTER_OPTIONS: { id: SourceFilter; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "steam", label: "STEAM" },
  { id: "epic", label: "EPIC" },
  { id: "gog", label: "GOG" },
  { id: "emulator", label: "RETRO" },
  { id: "custom", label: "CUSTOM" },
];

export function FilterStrip({
  activeFilter,
  onChangeFilter,
  searchQuery,
  onChangeSearch,
  searchOpen,
  onToggleSearch,
  controllerKind,
  counts,
}: FilterStripProps) {
  return (
    <div className="filter-strip">
      <div className="filter-rail-group">
        <ControllerGlyph kind={controllerKind} button="lb" />
        <div className="filter-pills" role="tablist" aria-label="Library source filter">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === opt.id}
              className={`filter-pill ${activeFilter === opt.id ? "is-selected" : ""}`}
              onClick={() => onChangeFilter(opt.id)}
            >
              <span>{opt.label}</span>
              <span className="mono-num filter-count">{counts[opt.id] ?? 0}</span>
            </button>
          ))}
        </div>
        <ControllerGlyph kind={controllerKind} button="rb" />
      </div>

      <div className="search-cluster">
        {searchOpen ? (
          <div className="search-box">
            <Search size={14} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Filter titles..."
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  onChangeSearch("");
                  onToggleSearch(false);
                }
              }}
            />
            <button
              type="button"
              className="search-clear"
              onClick={() => {
                onChangeSearch("");
                onToggleSearch(false);
              }}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="search-trigger"
            onClick={() => onToggleSearch(true)}
            title="Search library (/)"
          >
            <Search size={15} />
            <span>Search</span>
          </button>
        )}
      </div>
    </div>
  );
}