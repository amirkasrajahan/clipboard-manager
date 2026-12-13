import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatTime } from '../utils/formatTime';
import { highlightMatch } from '../utils/highlightMatch';
import { detectKind } from '../utils/detectKind';
import './ClipboardItem.css';

// a single clipboard card
// gets: the item data, copy function, and selection-related stuff from App
export function ClipboardItem({ item,
  onCopy, selectingMode,
  isSelected, onToggle,
  selectionOrder, searchQuery,
  note, onNoteChange,
  isFavorite, onToggleFavorite, onDelete }) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const kind = detectKind(item.text);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingNote, setEditingNote] = useState(false); // true once "Add note" was chosen
  const menuRef = useRef(null);
  const noteRef = useRef(null);
  const popupRef = useRef(null);
  const [flipUp, setFlipUp] = useState(false);

  // the list scrolls and clips whatever sticks out of it, so on the last cards the
  // menu would be cut off. Measure before paint and open it upward when it overflows.
  useLayoutEffect(() => {
    if (!menuOpen) {
      setFlipUp(false);
      return;
    }
    const listBottom = menuRef.current.closest('.item-list').getBoundingClientRect().bottom;
    setFlipUp(popupRef.current.getBoundingClientRect().bottom > listBottom);
  }, [menuOpen]);

  // while the menu is open, a click anywhere else or Escape closes it
  useEffect(() => {
    if (!menuOpen) return;
    const closeOnClick = (e) => {
      if (!menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const closeOnEscape = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', closeOnClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [menuOpen]);

  // a note that already exists is always shown; otherwise the box appears
  // (and takes focus) only after "Add note"
  const showNote = note !== '' || editingNote;
  const handleNoteItem = () => {
    setMenuOpen(false);
    if (noteRef.current) noteRef.current.focus();
    else setEditingNote(true);
  };

  // copies text back to system clipboard (goes through electron ipc, or navigator.clipboard
  // if theres no window.electronAPI) then flashes "copied!" for 1.5s. copied/expanded are
  // LOCAL state to this card, not in App - so each card animates independently
  const handleCopyClick = async () => {
    if (!(await onCopy(item.text))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // toggles between showing full text vs first 100 chars
  // e.stopPropagation() is important here - without it clicking expand would ALSO
  // bubble up to the <li>'s onClick and trigger a copy/select, since this button lives inside it
  const handleExpand = (e) => {
    e.stopPropagation();
    setExpanded((prev) => !prev);
  };

  return (
    <li
      className={`clipboard-item ${selectingMode ? 'selectable' : ''} ${selectingMode && isSelected ? 'selected' : ''}`}
      // in select mode clicking the card toggles the checkbox. Otherwise clicking does
      // nothing (so text can be selected); copying is the Copy button's job
      onClick={selectingMode ? () => onToggle(item.id) : undefined}
    >
      {selectingMode && (
        <div
          onClick={(e) => { e.stopPropagation(); onToggle(item.id); }}
          className={`select-badge ${isSelected ? 'selected' : ''}`}
        >
          {isSelected ? selectionOrder : ''}
        </div>
      )}

      {!selectingMode && (
        <div className="item-menu" ref={menuRef}>
          <button
            className="menu-btn"
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(e) => { e.stopPropagation(); setMenuOpen((open) => !open); }}
          >
            ⋯
          </button>
          {menuOpen && (
            <div className={`menu ${flipUp ? 'up' : ''}`} role="menu" ref={popupRef}>
              <button role="menuitem" onClick={(e) => { e.stopPropagation(); handleNoteItem(); }}>
                {note ? 'Edit note' : 'Add note'}
              </button>
              <button
                role="menuitem"
                className="danger"
                onClick={(e) => { e.stopPropagation(); onDelete(); }}
              >
                Delete
              </button>
            </div>
          )}
        </div>
      )}

      {/* star button - gold when favorited, barely visible when not */}
      <div
        onClick={(e) => { e.stopPropagation(); onToggleFavorite(); }}
        className={`favorite-star ${isFavorite ? 'active' : ''}`}
      >
        ★
      </div>

      {/* show full text if expanded, otherwise cap at 100 chars */}
      <div className="item-text">
        {expanded
          ? highlightMatch(item.text, searchQuery)
          : highlightMatch(
              item.text.length > 100 ? item.text.slice(0, 100) + '...' : item.text,
              searchQuery
            )}
      </div>

      {/* expand/collapse button - only shows when text is long enough to need it */}
      {item.text.length > 100 && (
        <div className="expand-toggle" onClick={handleExpand}>
          <span className={`expand-arrow ${expanded ? 'expanded' : ''}`}>▼</span>
          <span>{expanded ? 'Show less' : 'Show more'}</span>
        </div>
      )}

      {showNote && (
        <div className="note-input-wrap">
          <input
            type="text"
            className="note-input"
            placeholder="Add a note..."
            value={note}
            ref={noteRef}
            autoFocus={editingNote}
            // left empty? take the box away again
            onBlur={() => { if (note === '') setEditingNote(false); }}
            onChange={(e) => onNoteChange(e.target.value)}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* bottom row: time + size on the left, copy hint or "Copied!" on the right */}
      <div className="item-meta">
        <span className="item-meta-left">
          <span className="item-kind" data-kind={kind}>{kind}</span>
          <span className="item-timestamp">{formatTime(item.time)}</span>
          <span className="item-char-count">{item.text.length} chars</span>
        </span>
        {!selectingMode && (
          <button className={`copy-btn ${copied ? 'copied' : ''}`} onClick={handleCopyClick}>
            {copied ? (
              '✓ Copied!'
            ) : (
              <>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="9" y="9" width="12" height="12" rx="2" />
                  <path d="M5 15V5a2 2 0 0 1 2-2h8" />
                </svg>
                Copy
              </>
            )}
          </button>
        )}
      </div>
    </li>
  );
}
