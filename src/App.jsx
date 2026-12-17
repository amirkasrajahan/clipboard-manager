import { useState, useEffect, useCallback, useRef } from 'react';
import { ClipboardItem } from './components/ClipboardItem';
import { ConcatBench } from './Views/ConcatBench';
import { History } from './Views/History';
import { FavoritesView } from './Views/FavoritesView';
import { detectKind } from './utils/detectKind';
import './App.css';


// URL of the backend Django server (always port 5001, no separate prod port).
// start it manually before running the app: cd backend && python manage.py runserver 5001
const API = 'http://localhost:5001';

// the 3 views, in tab-bar order — module scope since it's static, not
// re-created every render
// icons are inline SVG paths (24x24 grid) so they look the same on every OS, unlike emoji
const TABS = [
  { label: 'History', view: 'history', icon: 'M9 4h6v3H9zM7 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1' },
  { label: 'Bench', view: 'bench', icon: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4' },
  { label: 'Favorites', view: 'favorites', icon: 'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z' },
];

export default function App() {
  const [history, setHistory] = useState([]);
  const [selectingMode, setSelectingMode] = useState(false);
  const [selectedList, setSelectedList] = useState([]);
  const [currentView, setCurrentView] = useState('history'); // 'history' | 'bench' | 'favorites'
  const [benchText, setBenchText] = useState('');
  const [benchItemCount, setBenchItemCount] = useState(0); // how many items the current bench text came from
  const [benchFiles, setBenchFiles] = useState([]); // chosen items that aren't text (images, PDFs)
  const [copied, setCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('All'); // 'All' | 'Link' | 'Email' | 'Code' | 'Text'
  const [error, setError] = useState(null); // toast message shown at the bottom, or null when hidden
  const searchInputRef = useRef(null)

  // loads whatever's already saved in the backend when the app starts (runs once, empty [] dep)
  useEffect(() => {
    fetch(`${API}/history`)
      .then((response) => response.json())
      .then((items) => {
        // API returns { id, text, timestamp, note, favorite }
        // reshape to what the UI expects: { id, text, time, note, favorite }
        setHistory(items.map((item) => ({ ...item, time: new Date(item.timestamp) })));
      })
      .catch(() => setError("Couldn't load clipboard history — is the backend running?"));
  }, []);

  // this is what electron.js's clipboard-update event actually calls (see useEffect
  // below). doesnt touch history state right away - sends to the backend first and only
  // updates the UI once the backend sends back the saved row (with a real id + timestamp)
  const addToHistory = useCallback((text) => {
    if (!text || !text.trim()) return; // ignore empty strings or whitespace-only strings
    fetch(`${API}/history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
      .then((response) => response.json().then((item) => ({ response, item })))
      .then(({ response, item }) => {
        if (!response.ok) {
          // backend rejected it (e.g. too long) — show why, don't store the error as an item
          setError(item.error || "Couldn't save clipboard item");
          return;
        }
        setHistory((prev) => {
          const withoutOldEntry = prev.filter((i) => i.id !== item.id);
          return [{ ...item, time: new Date(item.timestamp) }, ...withoutOldEntry].slice(0, 50);
        });
      })
      .catch(() => setError("Couldn't save clipboard item"));
  }, []);

  // THIS is where electron actually connects to react. window.electronAPI comes from
  // preload.js. onClipboardUpdate(addToHistory) makes addToHistory the callback that
  // fires every time electron.js's polling loop sees a new clipboard value.
  // also grabs whatever was already on the clipboard before the app even opened
  useEffect(() => {
    if (!window.electronAPI) return; // so it doesnt crash if opened in a normal browser tab (no electron)
    window.electronAPI.getClipboard().then((text) => addToHistory(text));
    const removeListener = window.electronAPI.onClipboardUpdate(addToHistory);
    return removeListener; // react auto-calls this on unmount, unsubscribes the listener
  }, [addToHistory]);

  // wrapped in useCallback (same reason as addToHistory above) so this function keeps
  // the same identity across renders - otherwise the useEffect below would think its
  // dependency changed every render and re-subscribe the listener every single time
  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Escape') {
      setSelectingMode(false);
      setSelectedList([]);
    }
    if (e.key === '/') {
      // dont steal focus if the user is already typing somewhere (like a note input) -
      // otherwise pressing "/" while writing a note would yank them into the search box
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      searchInputRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);


  // returns true if the text reached the clipboard, so callers only say "Copied!" when it did
  const handleCopy = async (text) => {
    try {
      if (window.electronAPI) {
        await window.electronAPI.writeClipboard(text);
      } else {
        await navigator.clipboard.writeText(text);
      }
      return true;
    } catch {
      setError("Couldn't copy to the clipboard");
      return false;
    }
  };

  // toggles select mode on/off and clears any checked items
  const handleSelect = () => {
    setSelectingMode((prev) => !prev);
    setSelectedList([]);
  };

  // adds/removes an id from selectedList. its an array on purpose not a Set -
  // keeps the order i clicked in, thats how the numbered badges on the cards work
  const toggleSelect = (id) => {
    setSelectedList((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const filteredHistory = history
    .filter((item) => kindFilter === 'All' || detectKind(item.text) === kindFilter)
    .filter((item) => item.text.toLowerCase().includes(searchQuery.toLowerCase()))
    .map((item) => {
      const text = item.text.toLowerCase();
      const query = searchQuery.toLowerCase();
      let score = 1;
      if (text.startsWith(query)) score = 3;
      // whole-word match, without building a regex out of raw user input
      // (a bare "(" or "*" in the search box would otherwise crash RegExp)
      else if (text.split(/\W+/).includes(query)) score = 2;
      return { ...item, score };
    })
    .sort((a, b) => b.score - a.score);

  const handleNoteChange = (id, value) => {
    // update local state immediately so the input stays responsive
    setHistory((prev) => prev.map((i) => i.id === id ? { ...i, note: value } : i));
    // persist to backend (fire and forget)
    fetch(`${API}/history/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: value }),
    })
      .then((response) => response.json().then((item) => ({ response, item })))
      .then(({ response, item }) => {
        if (!response.ok) setError(item.error || "Couldn't save note");
      })
      .catch(() => setError("Couldn't save note"));
  };

  // optimistic update - flips the star on screen right away instead of waiting for
  // the backend to respond. PATCH runs in the background (fire and forget, no error
  // handling rn so if it fails the UI just stays wrong til next reload)
  const toggleFavorite = (id) => {
    setHistory((prev) => prev.map((i) => {
      if (i.id !== id) return i;
      const next = !i.favorite;
      fetch(`${API}/history/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ favorite: next }),
      })
        .then((response) => response.json().then((item) => ({ response, item })))
        .then(({ response, item }) => {
          if (!response.ok) setError(item.error || "Couldn't update favorite");
        })
        .catch(() => setError("Couldn't update favorite"));
      return { ...i, favorite: next };
    }));
  };

  // add selected items to bench in click order, then jump to the bench view
  const handleAddToBench = () => {
    const selectedItems = selectedList.map((id) => history.find((item) => item.id === id));
    // text is joined into the textbox; everything else gets its own section
    const textItems = selectedItems.filter((item) => item.type === 'text' || !item.type);
    setBenchText(textItems.map((item) => item.text).join('\n\n'));
    setBenchItemCount(textItems.length);
    setBenchFiles(selectedItems.filter((item) => !textItems.includes(item)));
    setCurrentView('bench');
    setSelectingMode(false);
  };

  // delete one item: remove it from the screen right away, tell the backend in the background
  const deleteItem = (id) => {
    fetch(`${API}/history/${id}`, { method: 'DELETE' })
      .then((response) => response.json().then((item) => ({ response, item })))
      .then(({ response, item }) => {
        if (!response.ok) setError(item.error || "Couldn't delete item");
      })
      .catch(() => setError("Couldn't delete item"));
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const handleDeleteSelected = () => {
    selectedList.forEach(deleteItem);
    setSelectedList([]);
    setSelectingMode(false);
  };

  return (
    <div className="app">

      {/* header - always visible regardless of which view you're on */}
      <header className="app-header">
        <h1 className="app-title">Clipboard Manager</h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span className="header-count">{history.length} items</span>
          {currentView !== 'bench' && history.length > 0 && (
            <button className="select-btn" onClick={handleSelect}>
              {selectingMode ? 'Cancel' : 'Select'}
            </button>
          )}
        </div>
      </header>

      {/* always-visible segmented tab bar — no extra click to switch views,
          unlike the hamburger dropdown this replaces */}
      <nav className="tab-bar">
        <div
          className="tab-indicator"
          style={{ transform: `translateX(${TABS.findIndex((t) => t.view === currentView) * 100}%)` }}
        />
        {TABS.map(({ label, icon, view }) => (
          <button
            key={view}
            onClick={() => setCurrentView(view)}
            className={`tab-btn ${currentView === view ? 'active' : ''}`}
          >
            <svg className="tab-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
            {label}
          </button>
        ))}
      </nav>

      {/* history view */}
      {currentView === 'history' && (
        <History
          history={history}
          filteredHistory={filteredHistory}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          searchInputRef={searchInputRef}
          kindFilter={kindFilter}
          setKindFilter={setKindFilter}
          selectingMode={selectingMode}
          selectedList={selectedList}
          setSelectedList={setSelectedList}
          onCopy={handleCopy}
          onToggle={toggleSelect}
          onNoteChange={handleNoteChange}
          onToggleFavorite={toggleFavorite}
          onAddToBench={handleAddToBench}
          onDeleteSelected={handleDeleteSelected}
          onDelete={deleteItem}
        />
      )}
      {currentView === 'bench' && (
      <ConcatBench
        handleCopy = {handleCopy}
        benchText = {benchText}
        setBenchText = {setBenchText}
        benchItemCount = {benchItemCount}
        benchFiles = {benchFiles}
        onClear = {() => { setBenchText(''); setBenchFiles([]); }}
      />
      )}
      

      {/* favorites view */}
      {currentView === 'favorites' && (
        <FavoritesView 
        history={history}
        selectingMode={selectingMode}
        selectedList={selectedList}
        toggleSelect={toggleSelect}
        handleCopy={handleCopy}
        toggleFavorite={toggleFavorite}
        handleNoteChange={handleNoteChange}
        onDelete={deleteItem}
        searchQuery={searchQuery}
        />
      )}

      {/* error toast - sits at the bottom, stays until dismissed or replaced */}
      {error && (
        <div className="error-toast">
          <span>{error}</span>
          <button className="error-toast-close" onClick={() => setError(null)}>×</button>
        </div>
      )}

    </div>
  );
}


