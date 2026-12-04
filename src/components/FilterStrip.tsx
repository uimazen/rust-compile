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
  { id: "all", label: "All" },
  { id: "steam", label: "Steam" },
  { id: "epic", label: "Epic" },
  { id: "gog", label: "GOG" },
  { id: "emulator", label: "Retro" },
  { id: "custom", label: "Custom" },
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

  const closeSearch = () => {
    onChangeSearch("");
    onToggleSearch(false);
  };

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
              <span>{opt.label}</span>
              <span className="filter-count mono-num">{counts[opt.id] ?? 0}</span>
            </button>
          ))}
        </div>
        <ControllerGlyph kind={controllerKind} button="rb" />
      </div>

      <div className="search-cluster">
        {searchOpen ? (
          <div className="search-field">
            <Search size={16} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Search your library"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Escape") closeSearch();
              }}
            />
            <button
              type="button"
              className="search-clear"
              onClick={closeSearch}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="search-trigger"
            onClick={() => onToggleSearch(true)}
            title="Search library (/)"
            aria-label="Search library"
          >
            <Search size={16} />
            <span>Search</span>
            <kbd>/</kbd>
          </button>
        )}
      </div>
    </div>
  );
}
