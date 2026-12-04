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
  const visibleFilters = FILTER_OPTIONS.filter(
    (opt) => opt.id === "all" || opt.id === activeFilter || (counts[opt.id] ?? 0) > 0
  );

  return (
    <div className="filter-strip">
      <div className="filter-rail-group">
        <ControllerGlyph kind={controllerKind} button="lb" />
        <div className="filter-tabs" role="tablist" aria-label="Library source filter">
          {visibleFilters.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={activeFilter === opt.id}
              className={`filter-tab ${activeFilter === opt.id ? "is-selected" : ""}`}
              onClick={() => onChangeFilter(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <ControllerGlyph kind={controllerKind} button="rb" />
      </div>

      <div className="search-cluster">
        {searchOpen ? (
          <div className="search-field">
            <Search size={14} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Search titles..."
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
            className="search-icon-trigger"
            onClick={() => onToggleSearch(true)}
            title="Search library (/)"
            aria-label="Search library"
          >
            <Search size={15} />
          </button>
        )}
      </div>
    </div>
  );
}