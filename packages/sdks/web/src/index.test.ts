import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test';
import type { TrackHandlerPayload } from '@openpanel/sdk';
import { JSDOM } from 'jsdom';
import { OpenPanel, type OpenPanelOptions } from './index';

const PAGE_URL = 'https://example.com/pricing';
const OUTGOING_URL = 'https://other.example/docs';

const DOM_GLOBALS = [
  'window',
  'document',
  'history',
  'sessionStorage',
  'HTMLElement',
  'MouseEvent',
  'Event',
] as const;

let dom: JSDOM;
let sent: TrackHandlerPayload[];

const startReplayRecorder = mock(() => undefined);
mock.module('./replay', () => ({
  startReplayRecorder,
  stopReplayRecorder: () => undefined,
}));

function createSdk(options: Omit<OpenPanelOptions, 'clientId'>) {
  return new OpenPanel({
    clientId: 'test-client',
    // Captures every payload before it reaches the network.
    filter: (payload) => {
      sent.push(payload);
      return false;
    },
    ...options,
  });
}

function click(element: Element) {
  element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
}

// The replay module is loaded with a dynamic import.
function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function sentTrackEvents() {
  return sent.flatMap((item) => (item.type === 'track' ? [item.payload] : []));
}

beforeEach(() => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: PAGE_URL,
  });
  for (const name of DOM_GLOBALS) {
    (globalThis as Record<string, unknown>)[name] = dom.window[name];
  }
  sent = [];
});

afterEach(() => {
  for (const name of DOM_GLOBALS) {
    delete (globalThis as Record<string, unknown>)[name];
  }
  dom.window.close();
});

describe('automatic click events', () => {
  test('fall back to the browser location when no screen view was tracked', () => {
    createSdk({ trackAttributes: true });

    const button = dom.window.document.createElement('button');
    button.setAttribute('data-track', 'cta');
    dom.window.document.body.appendChild(button);
    click(button);

    const [cta] = sentTrackEvents();
    expect(cta?.name).toBe('cta');
    expect(cta?.properties).toMatchObject({ __path: PAGE_URL });
  });

  test('outgoing link clicks carry the current page', () => {
    const sdk = createSdk({ trackOutgoingLinks: true });
    sdk.screenView(PAGE_URL);

    const link = dom.window.document.createElement('a');
    link.setAttribute('href', OUTGOING_URL);
    link.setAttribute('title', 'Docs');
    dom.window.document.body.appendChild(link);
    click(link);

    const [, linkOut] = sentTrackEvents();
    expect(linkOut?.name).toBe('link_out');
    expect(linkOut?.properties).toMatchObject({
      href: OUTGOING_URL,
      text: 'Docs',
      __path: PAGE_URL,
    });
  });

  test('data-track clicks carry the current page', () => {
    const sdk = createSdk({ trackAttributes: true });
    sdk.screenView(PAGE_URL);

    const button = dom.window.document.createElement('button');
    button.setAttribute('data-track', 'cta');
    button.setAttribute('data-cta-target', 'signup');
    dom.window.document.body.appendChild(button);
    click(button);

    const [, cta] = sentTrackEvents();
    expect(cta?.name).toBe('cta');
    expect(cta?.properties).toMatchObject({
      ctaTarget: 'signup',
      __path: PAGE_URL,
    });
  });
});

describe('pending revenue', () => {
  test('a tracker that never uses it reads nothing from session storage', () => {
    const storage = (globalThis as any).sessionStorage as Storage;
    const reads: string[] = [];
    const getItem = storage.getItem.bind(storage);
    storage.getItem = (key: string) => {
      reads.push(key);
      return getItem(key);
    };
    createSdk({ trackScreenViews: true });
    expect(reads).toEqual([]);
  });

  test('a later page flushes what an earlier page left pending', async () => {
    createSdk({}).pendingRevenue(1999, { plan: 'pro' });
    await createSdk({}).flushRevenue();
    expect(sentTrackEvents()).toEqual([
      expect.objectContaining({
        name: 'revenue',
        properties: expect.objectContaining({ __revenue: 1999, plan: 'pro' }),
      }),
    ]);
  });
});

describe('automated browsers', () => {
  const visit = async (url: string, webdriver: boolean) => {
    dom.reconfigure({ url });
    const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { webdriver },
    });
    createSdk({}).track('signup');
    await settle();
    if (own) {
      Object.defineProperty(globalThis, 'navigator', own);
    }
    return sentTrackEvents().length;
  };

  test('are not counted on a public site', async () => {
    expect(await visit(PAGE_URL, true)).toBe(0);
  });

  test('are counted on localhost, and people everywhere', async () => {
    expect(await visit('http://localhost:3000/', true)).toBe(1);
    expect(await visit(PAGE_URL, false)).toBe(2);
  });
});

describe('session replay', () => {
  beforeEach(() => startReplayRecorder.mockClear());

  test('a disabled SDK records nothing until ready()', async () => {
    const sdk = createSdk({ disabled: true, sessionReplay: { enabled: true } });
    await settle();
    expect(startReplayRecorder).not.toHaveBeenCalled();

    sdk.ready();
    sdk.ready();
    await settle();
    expect(startReplayRecorder).toHaveBeenCalledTimes(1);
  });

  test('an enabled SDK records from construction', async () => {
    const sdk = createSdk({ sessionReplay: { enabled: true } });
    await settle();
    expect(startReplayRecorder).toHaveBeenCalledTimes(1);

    sdk.ready();
    await settle();
    expect(startReplayRecorder).toHaveBeenCalledTimes(1);
  });

  test('a session left out of the sample stays out after ready()', async () => {
    const random = spyOn(Math, 'random')
      .mockReturnValueOnce(0.9)
      .mockReturnValueOnce(0.1);
    const sdk = createSdk({
      disabled: true,
      sessionReplay: { enabled: true, sampleRate: 0.5 },
    });
    sdk.ready();
    sdk.ready();
    await settle();
    expect(startReplayRecorder).not.toHaveBeenCalled();
    random.mockRestore();
  });
});
