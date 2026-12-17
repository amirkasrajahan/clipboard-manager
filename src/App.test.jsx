// UI tests: render the whole app and use it like a person would. Only the two
// edges are faked: the Django API (fetch) and Electron (window.electronAPI).
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';

const ago = (ms) => new Date(Date.now() - ms).toISOString();
const item = (id, text, extra = {}) => ({
  id, text, timestamp: ago(0), note: '', favorite: false, ...extra,
});

const reply = (body, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

// a tiny in-memory stand-in for the backend
function fakeBackend(items = []) {
  let nextId = 100;
  global.fetch = jest.fn((url, { method = 'GET', body } = {}) => {
    const data = body && JSON.parse(body);
    if (method === 'GET') return reply(items);
    if (method === 'POST') {
      const existing = items.find((i) => i.text === data.text);
      return reply(existing || item(nextId++, data.text), existing ? 200 : 201);
    }
    return reply({});
  });
}

// replaces every non-GET reply, to play out failures
function failWrites(response) {
  const backend = global.fetch;
  global.fetch = jest.fn((url, options) => (options ? response() : backend(url)));
}

const sent = (method) =>
  global.fetch.mock.calls
    .filter(([, options]) => options?.method === method)
    .map(([url, options]) => [url, options.body && JSON.parse(options.body)]);

const card = (text) => screen.getByText(text).closest('li');
const cardTexts = () =>
  screen.queryAllByRole('listitem').map((li) => li.querySelector('.item-text').textContent);
const button = (name) => screen.getByRole('button', { name });
const openMenu = (user, text) =>
  user.click(within(card(text)).getByRole('button', { name: 'More actions' }));
// notes start hidden: open the card's menu and choose "Add note"
async function addNote(user, text) {
  await openMenu(user, text);
  await user.click(screen.getByRole('menuitem', { name: 'Add note' }));
  return within(card(text)).getByPlaceholderText('Add a note...');
}

async function start(items) {
  const user = userEvent.setup();
  fakeBackend(items);
  render(<App />);
  await screen.findByText(`${items.length} items`);
  return user;
}

afterEach(() => {
  delete window.electronAPI;
});

describe('loading history', () => {
  test('shows the empty states when nothing is saved', async () => {
    const user = await start([]);
    expect(screen.getByText('No clipboard history yet.')).toBeInTheDocument();
    await user.click(button(/Favorites/));
    expect(screen.getByText('No favorites yet.')).toBeInTheDocument();
  });

  test('says so when the backend is down, and the message can be closed', async () => {
    const user = userEvent.setup();
    global.fetch = jest.fn(() => Promise.reject(new Error('offline')));
    render(<App />);
    expect(await screen.findByText(/is the backend running/)).toBeInTheDocument();
    await user.click(button('×'));
    expect(screen.queryByText(/is the backend running/)).not.toBeInTheDocument();
  });

  test('shows how old each item is', async () => {
    await start([
      item(1, 'now'),
      item(2, 'minutes', { timestamp: ago(5 * 60000) }),
      item(3, 'hours', { timestamp: ago(3 * 3600000) }),
      item(4, 'days', { timestamp: ago(3 * 86400000) }),
    ]);
    expect(card('now')).toHaveTextContent('just now');
    expect(card('minutes')).toHaveTextContent('5m ago');
    expect(card('hours')).toHaveTextContent('3h ago');
    expect(card('days')).toHaveTextContent(new Date(Date.now() - 3 * 86400000).toLocaleDateString());
  });
});

describe('age of an item', () => {
  test('stays "just now" for the whole first minute, never "0m ago"', async () => {
    await start([
      item(1, 'almost a minute', { timestamp: ago(45000) }),
      item(2, 'just over', { timestamp: ago(61000) }),
    ]);
    expect(card('almost a minute')).toHaveTextContent('just now');
    expect(card('just over')).toHaveTextContent('1m ago');
  });
});

describe('kind of an item', () => {
  test('each card is labelled as a link, email, code or plain text', async () => {
    await start([
      item(1, 'https://example.com/docs?page=2'),
      item(2, 'amir@example.com'),
      item(3, 'git checkout -b fix/thing'),
      item(4, 'def add(a, b):\n    return a + b'),
      item(5, 'Meeting moved to Thursday'),
      item(6, 'see https://example.com for details'),
    ]);
    const kinds = screen
      .getAllByRole('listitem')
      .map((li) => li.querySelector('.item-kind').textContent);
    expect(kinds).toEqual(['Link', 'Email', 'Code', 'Code', 'Text', 'Text']);
  });
});

describe('filtering by kind', () => {
  const items = [
    item(1, 'https://example.com/a'),
    item(2, 'amir@example.com'),
    item(3, 'git status'),
    item(4, 'example sentence'),
  ];

  test('a kind chip shows only that kind, and All brings everything back', async () => {
    const user = await start(items);
    await user.click(button('Link'));
    expect(cardTexts()).toEqual(['https://example.com/a']);
    expect(button('Link')).toHaveAttribute('aria-pressed', 'true');
    expect(button('All')).toHaveAttribute('aria-pressed', 'false');
    await user.click(button('All'));
    expect(cardTexts()).toHaveLength(4);
  });

  test('works together with search', async () => {
    const user = await start(items);
    await user.type(screen.getByPlaceholderText(/Search/), 'example');
    expect(cardTexts()).toHaveLength(3);
    await user.click(button('Email'));
    expect(cardTexts()).toEqual(['amir@example.com']);
  });

  test('says so when nothing matches', async () => {
    const user = await start(items);
    await user.click(button('Code'));
    await user.type(screen.getByPlaceholderText(/Search/), 'zzz');
    expect(screen.getByText('Nothing matches.')).toBeInTheDocument();
  });
});

describe('copying', () => {
  test('the Copy button copies the text and confirms for a moment', async () => {
    const user = await start([item(1, 'hello')]);
    await user.click(within(card('hello')).getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe('hello');
    expect(within(card('hello')).getByRole('button', { name: /Copied!/ })).toBeInTheDocument();
    await waitFor(
      () => expect(within(card('hello')).getByRole('button', { name: 'Copy' })).toBeInTheDocument(),
      { timeout: 2500 },
    );
  });

  test('a failed copy shows a message instead of claiming "Copied!"', async () => {
    const user = await start([item(1, 'hello')]);
    jest.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await user.click(within(card('hello')).getByRole('button', { name: 'Copy' }));
    expect(await screen.findByText("Couldn't copy to the clipboard")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Copied!/ })).not.toBeInTheDocument();

    // same for Copy All on the bench
    await user.click(button('Select'));
    await user.click(screen.getByText('hello'));
    await user.click(button('Add to Bench'));
    await user.click(button('Copy All'));
    expect(screen.queryByRole('button', { name: 'Copied!' })).not.toBeInTheDocument();
  });

  test('clicking the card itself does not copy, so its text can be selected', async () => {
    const user = await start([item(1, 'hello')]);
    await navigator.clipboard.writeText('untouched');
    await user.click(screen.getByText('hello'));
    expect(await navigator.clipboard.readText()).toBe('untouched');
    expect(within(card('hello')).queryByRole('button', { name: /Copied!/ })).not.toBeInTheDocument();
  });

  test('long text is cut at 100 characters until expanded', async () => {
    const long = 'x'.repeat(150);
    const user = await start([item(1, long)]);
    expect(cardTexts()).toEqual([`${'x'.repeat(100)}...`]);
    await user.click(screen.getByText('Show more'));
    expect(cardTexts()).toEqual([long]);
    await user.click(screen.getByText('Show less'));
    expect(cardTexts()).toEqual([`${'x'.repeat(100)}...`]);
  });
});

describe('Electron clipboard', () => {
  let onUpdate;
  let unsubscribe;
  beforeEach(() => {
    unsubscribe = jest.fn();
    window.electronAPI = {
      getClipboard: jest.fn(() => Promise.resolve('')),
      writeClipboard: jest.fn(() => Promise.resolve()),
      onClipboardUpdate: jest.fn((callback) => {
        onUpdate = callback;
        return unsubscribe;
      }),
    };
  });

  test('saves newly copied text, newest first, without duplicates', async () => {
    const user = await start([item(1, 'old'), item(2, 'older')]);
    await act(async () => onUpdate('brand new'));
    await act(async () => onUpdate('older'));
    expect(cardTexts()).toEqual(['older', 'brand new', 'old']);
    await user.click(within(card('old')).getByRole('button', { name: 'Copy' }));
    expect(window.electronAPI.writeClipboard).toHaveBeenCalledWith('old');
  });

  test('ignores blank text and stops listening on close', async () => {
    fakeBackend([]);
    const { unmount } = render(<App />);
    await screen.findByText('0 items');
    await act(async () => onUpdate('   '));
    expect(sent('POST')).toEqual([]);
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });

  test.each([
    ['shows the reason the backend gave', () => reply({ error: 'text is too long' }, 400), 'text is too long'],
    ['falls back to a general message', () => reply({}, 500), "Couldn't save clipboard item"],
    ['copes with no answer', () => Promise.reject(new Error()), "Couldn't save clipboard item"],
  ])('when saving fails it %s', async (_, response, message) => {
    await start([]);
    failWrites(response);
    await act(async () => onUpdate('something'));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe('search', () => {
  test('filters, highlights, and ranks "starts with" above "whole word" above the rest', async () => {
    const user = await start([
      item(1, 'concatenate'),
      item(2, 'my cat sleeps'),
      item(3, 'cat food'),
      item(4, 'dog'),
    ]);
    await user.type(screen.getByPlaceholderText('Search clipboard history...'), 'CAT');
    expect(cardTexts()).toEqual(['cat food', 'my cat sleeps', 'concatenate']);
    expect(document.querySelectorAll('mark')).toHaveLength(3);
  });

  test('"/" jumps to the search box, but not while typing a note', async () => {
    const user = await start([item(1, 'hello')]);
    const search = screen.getByPlaceholderText('Search clipboard history...');
    await user.keyboard('/');
    expect(search).toHaveFocus();
    const note = await addNote(user, 'hello');
    await user.type(note, 'a/b');
    expect(note).toHaveFocus();
    expect(note).toHaveValue('a/b');
  });

    test('"/" does nothing when there is no search box', async () => {
    const errors = [];
    const record = (event) => {
      errors.push(event.message);
      event.preventDefault();
    };
    window.addEventListener('error', record);

    const user = await start([]);
    await user.keyboard('/');
    window.removeEventListener('error', record);

    expect(errors).toEqual([]);
  });
});

describe('notes and favorites', () => {
  test('a note is saved as you type', async () => {
    const user = await start([item(1, 'hello'), item(2, 'other')]);
    await user.type(await addNote(user, 'hello'), 'hi');
    expect(sent('PATCH').pop()).toEqual(['http://localhost:5001/history/1', { note: 'hi' }]);
  });

  test('starring an item puts it in Favorites, where it can be edited and unstarred', async () => {
    const user = await start([item(1, 'hello'), item(2, 'other')]);
    await user.click(within(card('hello')).getByText('★'));
    await user.click(button(/Favorites/));
    expect(cardTexts()).toEqual(['hello']);
    await user.type(await addNote(user, 'hello'), 'x');
    await user.click(screen.getByText('★'));
    expect(screen.getByText('No favorites yet.')).toBeInTheDocument();
    expect(sent('PATCH').map(([, body]) => body)).toEqual([
      { favorite: true }, { note: 'x' }, { favorite: false },
    ]);
  });

  test.each([
    ['note', 'the reason', () => reply({ error: 'not found' }, 404), 'not found'],
    ['note', 'a general message', () => reply({}, 500), "Couldn't save note"],
    ['note', 'a message with no answer', () => Promise.reject(new Error()), "Couldn't save note"],
    ['favorite', 'the reason', () => reply({ error: 'not found' }, 404), 'not found'],
    ['favorite', 'a general message', () => reply({}, 500), "Couldn't update favorite"],
    ['favorite', 'a message with no answer', () => Promise.reject(new Error()), "Couldn't update favorite"],
  ])('a failed %s change shows %s', async (kind, _, response, message) => {
    const user = await start([item(1, 'hello')]);
    failWrites(response);
    if (kind === 'note') await user.type(await addNote(user, 'hello'), 'a');
    else await user.click(screen.getByText('★'));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe('card menu', () => {
  test('notes stay hidden until asked for, and a saved note is always shown', async () => {
    const user = await start([item(1, 'plain'), item(2, 'noted', { note: 'remember' })]);
    expect(within(card('plain')).queryByPlaceholderText('Add a note...')).not.toBeInTheDocument();
    expect(within(card('noted')).getByDisplayValue('remember')).toBeInTheDocument();

    await openMenu(user, 'plain');
    await user.click(screen.getByRole('menuitem', { name: 'Add note' }));
    expect(within(card('plain')).getByPlaceholderText('Add a note...')).toHaveFocus();

    await openMenu(user, 'noted');
    await user.click(screen.getByRole('menuitem', { name: 'Edit note' }));
    expect(within(card('noted')).getByDisplayValue('remember')).toHaveFocus();
  });

  test('an empty note box goes away when you click off it, a filled one stays', async () => {
    const user = await start([item(1, 'hello')]);
    await addNote(user, 'hello');
    await user.click(document.body);
    expect(screen.queryByPlaceholderText('Add a note...')).not.toBeInTheDocument();

    await user.type(await addNote(user, 'hello'), 'hi');
    await user.click(document.body);
    expect(screen.getByDisplayValue('hi')).toBeInTheDocument();
  });

  test('opening the menu does not copy the card; Escape and outside clicks close it', async () => {
    const user = await start([item(1, 'hello')]);
    await openMenu(user, 'hello');
    expect(within(card('hello')).queryByRole('button', { name: /Copied!/ })).not.toBeInTheDocument();
    expect(screen.getByRole('menu')).not.toHaveClass('up');
    await user.keyboard('a');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await openMenu(user, 'hello');
    await user.click(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('the menu opens upward when it would be cut off at the bottom of the list', async () => {
    // jsdom has no layout, so fake it: the menu ends at 500px, the list at 400px
    const spy = jest
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function box() {
        return { bottom: this.classList.contains('menu') ? 500 : 400 };
      });
    const user = await start([item(1, 'last card')]);
    await openMenu(user, 'last card');
    expect(screen.getByRole('menu')).toHaveClass('up');
    spy.mockRestore();
  });

  test('Delete removes just that card, from the screen and the backend', async () => {
    const user = await start([item(1, 'keep'), item(2, 'remove')]);
    await openMenu(user, 'remove');
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(cardTexts()).toEqual(['keep']);
    expect(sent('DELETE').map(([url]) => url)).toEqual(['http://localhost:5001/history/2']);
  });

  test('Delete also works from the Favorites tab', async () => {
    const user = await start([item(1, 'star', { favorite: true }), item(2, 'plain')]);
    await user.click(button(/Favorites/));
    await openMenu(user, 'star');
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(screen.getByText('No favorites yet.')).toBeInTheDocument();
    expect(sent('DELETE').map(([url]) => url)).toEqual(['http://localhost:5001/history/1']);
  });

  test('a failed delete from the menu shows the reason', async () => {
    const user = await start([item(1, 'hello')]);
    failWrites(() => reply({ error: 'not found' }, 404));
    await openMenu(user, 'hello');
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(await screen.findByText('not found')).toBeInTheDocument();
  });

  test('there is no menu while selecting', async () => {
    const user = await start([item(1, 'hello')]);
    await user.click(button('Select'));
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
  });
});

describe('selecting', () => {
  const three = () => [item(1, 'one'), item(2, 'two'), item(3, 'three')];

  test('numbers follow click order, and the bench joins them in that order', async () => {
    const user = await start(three());
    await user.click(button('Select'));
    await user.click(screen.getByText('two'));
    await user.click(card('one').querySelector('.select-badge'));
    expect(card('two').querySelector('.select-badge')).toHaveTextContent('1');
    expect(card('one').querySelector('.select-badge')).toHaveTextContent('2');
    await user.click(screen.getByText('three'));
    await user.click(screen.getByText('three'));
    await user.click(button('Add to Bench'));

    const bench = screen.getByRole('textbox');
    expect(bench).toHaveValue('two\n\none');
    expect(screen.getByText('2 items chosen to concat')).toBeInTheDocument();
    await user.click(button('Copy All'));
    expect(await navigator.clipboard.readText()).toBe('two\n\none');
    expect(button('Copied!')).toBeInTheDocument();
    await waitFor(() => expect(button('Copy All')).toBeInTheDocument(), { timeout: 2500 });

    await user.type(bench, '!');
    expect(bench).toHaveValue('two\n\none!');
    await user.click(button('Clear'));
    expect(bench).toHaveValue('');
    expect(screen.queryByText(/chosen to concat/)).not.toBeInTheDocument();
  });

  test('the bench says "item" for a single one', async () => {
    const user = await start(three());
    await user.click(button('Select'));
    await user.click(screen.getByText('one'));
    await user.click(button('Add to Bench'));
    expect(screen.getByText('1 item chosen to concat')).toBeInTheDocument();
  });

  describe('bench sections by type', () => {
    const mixed = () => [
      item(1, 'one'),
      item(2, 'report.pdf', { type: 'pdf' }),
      item(3, 'shot.png', { type: 'image' }),
    ];
    const pick = async (user, ...texts) => {
      await user.click(button('Select'));
      for (const text of texts) await user.click(screen.getByText(text));
      await user.click(button('Add to Bench'));
    };

    test('PDFs and images get their own sections, text stays in the textbox', async () => {
      const user = await start(mixed());
      await pick(user, 'report.pdf', 'one', 'shot.png');

      expect(screen.getByRole('textbox')).toHaveValue('one');
      expect(screen.getByText('1 item chosen to concat')).toBeInTheDocument();
      const pdfs = screen.getByRole('heading', { name: 'PDFs' }).closest('section');
      expect(within(pdfs).getByText('report.pdf')).toBeInTheDocument();
      const images = screen.getByRole('heading', { name: 'Images' }).closest('section');
      expect(within(images).getByText('shot.png')).toBeInTheDocument();
    });

    test('a section only appears when it has something in it', async () => {
      const user = await start(mixed());
      await pick(user, 'one');
      expect(screen.queryByRole('heading', { name: 'PDFs' })).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Images' })).not.toBeInTheDocument();
    });

    test('Clear empties the file sections too', async () => {
      const user = await start(mixed());
      await pick(user, 'report.pdf');
      await user.click(button('Clear'));
      expect(screen.queryByRole('heading', { name: 'PDFs' })).not.toBeInTheDocument();
    });
  });

  test('Escape and Cancel both leave select mode', async () => {
    const user = await start(three());
    await user.click(button('Select'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Select All' })).not.toBeInTheDocument();
    await user.click(button('Select'));
    await user.click(button('Cancel'));
    expect(screen.queryByRole('button', { name: 'Select All' })).not.toBeInTheDocument();
  });

  test('Select All then trash deletes everything', async () => {
    const user = await start(three());
    await user.click(button('Select'));
    await user.click(button('Select All'));
    await user.click(button('🗑️'));
    expect(screen.getByText('No clipboard history yet.')).toBeInTheDocument();
    expect(sent('DELETE').map(([url]) => url)).toEqual(
      [1, 2, 3].map((id) => `http://localhost:5001/history/${id}`),
    );
  });

  test.each([
    ['the reason', () => reply({ error: 'not found' }, 404), 'not found'],
    ['a general message', () => reply({}, 500), "Couldn't delete item"],
    ['a message with no answer', () => Promise.reject(new Error()), "Couldn't delete item"],
  ])('a failed delete shows %s', async (_, response, message) => {
    const user = await start(three());
    failWrites(response);
    await user.click(button('Select'));
    await user.click(screen.getByText('one'));
    await user.click(button('🗑️'));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
