import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostPreview } from '@/components/features/PostPreview';
import { PostReadiness } from '@/components/features/PostReadiness';
import { INSTAGRAM } from '@/lib/contracts';
import { planFit, shapesFor, suggestedChoice, type FitChoice, type FitPlan, type FitShape } from '@/lib/image/instagram-fit';
import type { Media } from '@/types/api';
import { dates, ID, renderScreen, stubApi } from './support';

/** The browser parts that a simulated browser lacks. The real ones are checked in a real browser. */
const picture = vi.hoisted(() => ({ loadPicture: vi.fn(), drawFit: vi.fn(), toJpeg: vi.fn() }));
vi.mock('@/lib/image/picture', () => picture);

const media = (changes: Partial<Media> = {}): Media => ({
  id: ID.other, workspace: ID.workspace, content: ID.content, uploadedBy: ID.user, type: 'image', url: 'https://res.cloudinary.com/x/a.jpg',
  publicId: 'a', fileName: 'a.jpg', mimeType: 'image/jpeg', size: 1_000, width: 3000, height: 4000, instagram: null, video: null, ...dates, ...changes,
});
const copy = { url: 'https://res.cloudinary.com/x/copy.jpg', width: 1440, height: 1800, size: 500 };
const lastPlan = (): FitPlan => picture.drawFit.mock.calls.at(-1)![2];

beforeEach(() => {
  picture.loadPicture.mockReset().mockResolvedValue({ naturalWidth: 3000, naturalHeight: 4000 });
  picture.drawFit.mockReset();
  picture.toJpeg.mockReset().mockResolvedValue(new File(['jpeg'], 'instagram.jpg', { type: 'image/jpeg' }));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('Fitting a picture', () => {
  const choice = (shape: FitShape, changes: Partial<FitChoice> = {}): FitChoice => ({ shape, mode: 'crop', position: 0.5, ...changes });
  const phone = { width: 3000, height: 4000 };

  it('starts with the choice that changes the picture least', () => {
    expect(suggestedChoice(phone).shape).toBe('upright');
    expect(suggestedChoice({ width: 3000, height: 1000 }).shape).toBe('wide');
    expect(suggestedChoice({ width: 1200, height: 900 }).shape).toBe('original');
    expect(shapesFor(phone)).toEqual(['upright', 'square', 'wide']);
  });

  it('keeps the chosen part of a tall photo', () => {
    const at = (position: number) => planFit(phone, choice('upright', { position }));
    expect(at(0)).toMatchObject({ width: 1440, height: 1800, slides: 'vertical', source: { x: 0, y: 0, width: 3000, height: 3750 } });
    expect(at(1).source.y).toBe(250);
    expect(at(0.5).source.y).toBe(125);
    expect(at(0).lost).toBeCloseTo(0.0625);
  });

  it('slides sideways on a wide picture', () => {
    const plan = planFit({ width: 3000, height: 1000 }, choice('square', { position: 1 }));
    expect(plan).toMatchObject({ width: 1000, height: 1000, slides: 'horizontal', source: { x: 2000, y: 0, width: 1000, height: 1000 } });
  });

  it('shows the whole picture centred, with nothing cut or stretched', () => {
    const plan = planFit({ width: 900, height: 1800 }, choice('square', { mode: 'whole' }));
    expect(plan).toMatchObject({ width: 1440, height: 1440, lost: 0, slides: null, source: { x: 0, y: 0, width: 900, height: 1800 } });
    expect(plan.target).toEqual({ x: 360, y: 0, width: 720, height: 1440 });
  });

  it('always makes something Instagram accepts, without enlarging it or leaving the picture', () => {
    const sizes = [[3000, 4000], [1080, 2340], [4000, 3000], [5000, 900], [1200, 628], [2480, 3508], [321, 500], [7, 9], [1, 1], [10_000, 100]];
    for (const [width, height] of sizes) {
      const size = { width, height };
      for (const shape of shapesFor(size)) {
        for (const mode of ['crop', 'whole'] as const) {
          for (const position of [0, 0.37, 1]) {
            const plan = planFit(size, { shape, mode, position });
            const label = `${width}x${height} ${shape} ${mode} ${position}`;
            expect(plan.width, label).toBeLessThanOrEqual(1440);
            if (plan.width > 100) {
              const ratio = plan.width / plan.height;
              expect(ratio, label).toBeGreaterThanOrEqual(INSTAGRAM.minRatio - INSTAGRAM.ratioTolerance);
              expect(ratio, label).toBeLessThanOrEqual(INSTAGRAM.maxRatio + INSTAGRAM.ratioTolerance);
            }
            const { source, target } = plan;
            expect(source.x + source.width, label).toBeLessThanOrEqual(width + 0.001);
            expect(source.y + source.height, label).toBeLessThanOrEqual(height + 0.001);
            expect(target.width, label).toBeLessThanOrEqual(Math.max(source.width, 1) + 1);
          }
        }
      }
    }
  });
});

describe('Fit for Instagram', () => {
  const open = async (item = media()) => {
    const saved = { ...item, instagram: copy };
    const sent = stubApi({
      listMedia: { data: [item] }, listPublications: { data: [] }, saveInstagramCopy: { data: saved },
      removeInstagramCopy: { data: { ...item, instagram: null } },
    });
    renderScreen(<PostReadiness contentId={ID.content} caption="Hello" />);
    await userEvent.click(await screen.findByRole('button', { name: item.instagram ? 'Change' : 'Fit for Instagram' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Fit for Instagram' }));
    await dialog.findByRole('img');
    return { sent, dialog };
  };

  it('crops, shows how much is lost, and saves exactly what is shown', async () => {
    const { sent, dialog } = await open();
    expect(dialog.getByText('6% of the picture is cut off.')).toBeTruthy();
    fireEvent.change(dialog.getByRole('slider', { name: 'Move up or down' }), { target: { value: '100' } });
    await waitFor(() => expect(lastPlan().source.y).toBe(250));

    await userEvent.click(dialog.getByRole('button', { name: 'Save copy' }));
    expect(await screen.findByText('Instagram: ready')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Uses a fitted copy, 1440 × 1800.')).toBeTruthy();
    expect(picture.toJpeg.mock.calls[0][0]).toBe(picture.drawFit.mock.calls.at(-1)![0]);
    const request = sent.find(({ name }) => name === 'saveInstagramCopy')!;
    expect(request.url.pathname).toContain(`/media/${ID.other}/instagram`);
    expect(((request.body as FormData).get('file') as File).type).toBe('image/jpeg');
  });

  it('can show the whole picture with white beside it', async () => {
    const { dialog } = await open();
    await userEvent.click(dialog.getByRole('radio', { name: 'Show the whole picture' }));
    expect(dialog.getByText(/whole picture is shown/)).toBeTruthy();
    expect(dialog.queryByRole('slider')).toBeNull();
    await waitFor(() => expect(lastPlan().lost).toBe(0));
    await userEvent.click(dialog.getByRole('radio', { name: 'Square (1:1)' }));
    await waitFor(() => expect(lastPlan()).toMatchObject({ width: 1440, height: 1440, lost: 0 }));
  });

  it('keeps the shape of a PNG that only has the wrong format', async () => {
    picture.loadPicture.mockResolvedValue({ naturalWidth: 1200, naturalHeight: 900 });
    const { dialog } = await open(media({ mimeType: 'image/png', width: 1200, height: 900 }));
    expect((dialog.getByRole('radio', { name: 'Keep its shape' }) as HTMLInputElement).checked).toBe(true);
    expect(dialog.getByText('Nothing is cut off.')).toBeTruthy();
    expect(dialog.queryByRole('radio', { name: 'Crop to fill' })).toBeNull();
    expect(lastPlan()).toMatchObject({ width: 1200, height: 900 });
  });

  it('works with the keyboard alone', async () => {
    const { dialog } = await open();
    const slider = dialog.getByRole('slider');
    for (let step = 0; document.activeElement !== slider && step < 10; step += 1) await userEvent.tab();
    expect(document.activeElement).toBe(slider);
    for (let step = 0; step < 12; step += 1) {
      await userEvent.tab();
      expect(screen.getByRole('dialog').contains(document.activeElement), `Tab ${step}`).toBe(true);
    }
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fit for Instagram' })));
  });

  it('keeps the window and the choices when saving fails', async () => {
    const { dialog } = await open();
    await userEvent.click(dialog.getByRole('radio', { name: 'Square (1:1)' }));
    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: 'CONFLICT', message: 'This post is scheduled. Cancel the schedule to change it.' } }), { status: 409 })
    ));
    await userEvent.click(dialog.getByRole('button', { name: 'Save copy' }));
    expect((await dialog.findByRole('alert')).textContent).toContain('Cancel the schedule');
    expect((dialog.getByRole('radio', { name: 'Square (1:1)' }) as HTMLInputElement).checked).toBe(true);
  });

  it('explains an image that cannot be opened, and does not save', async () => {
    picture.loadPicture.mockRejectedValue(new Error('decode'));
    stubApi({ listMedia: { data: [media()] }, listPublications: { data: [] } });
    renderScreen(<PostReadiness contentId={ID.content} caption="Hello" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Fit for Instagram' }));
    expect(await screen.findByText(/could not be opened/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save copy' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('removes a copy', async () => {
    const sent = stubApi({
      listMedia: { data: [media({ instagram: copy })] }, listPublications: { data: [] }, removeInstagramCopy: { data: media() },
      getContent: { data: { id: ID.content, workspace: ID.workspace, createdBy: ID.user, caption: null, status: 'draft', scheduledAt: null, ...dates } },
    });
    renderScreen(<PostReadiness contentId={ID.content} caption="Hello" />);
    expect(await screen.findByText('Instagram: ready')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Remove copy' }));
    await waitFor(() => expect(sent.some(({ name }) => name === 'removeInstagramCopy')).toBe(true));
  });

  it('is offered only for problems it solves', async () => {
    const cases: Array<[Media, string, boolean]> = [
      [media({ width: 1080, height: 1080 }), 'Hello', false],
      [media({ width: 1080, height: 1080 }), '#tag '.repeat(31), false],
      [media({ mimeType: 'image/gif' }), 'Hello', false],
      [media({ width: 1080, height: 1080, size: 9 * 1024 * 1024 }), 'Hello', true],
    ];
    for (const [item, caption, offered] of cases) {
      stubApi({ listMedia: { data: [item] }, listPublications: { data: [] } });
      renderScreen(<PostReadiness contentId={ID.content} caption={caption} />);
      await screen.findByText(/^Instagram: /);
      expect(!!screen.queryByRole('button', { name: 'Fit for Instagram' })).toBe(offered);
      cleanup();
    }
  });

  it('is previewed on Instagram only', () => {
    const item = media({ instagram: copy });
    for (const [platform, url] of [['instagram', copy.url], ['facebook', item.url]] as const) {
      renderScreen(<PostPreview account={{ platform, accountName: 'A' }} caption={null} media={[item]} />);
      expect(screen.getByRole('img').getAttribute('src')).toBe(url);
      cleanup();
    }
  });
});
