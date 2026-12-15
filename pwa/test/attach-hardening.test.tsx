// Attach hardening (desktop polish wave 246): the small items review 3686 left
// on the composer's attach engine, and the limit's words. Each case below was
// written red first against the unchanged engine.
//   F1  a declared picture with NO usable extension whose bytes do not decode
//       goes up as a document, as `photo.jfif` already does;
//   F2  the retry of that fallback chip, over the limit, sends no request;
//   F3  a re-encode no smaller than the original replaces it only over 2048 px,
//       and "still … after shrinking" is said only of a re-encode that is smaller;
//   and the refusal table's 12 MB is derived from the one limit.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ToastHost } from '@overlord/ui';
import { api } from '../src/lib/api';
import { tooLargeText, useStagedImages } from '../src/session/useAttachImage';
import { CLIP_MAX_BYTES } from '../../shared/api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.doUnmock('../../shared/api');
  vi.resetModules();
});

const ID = 'lane-a-project-a';
const CLIP = { path: '/home/u/.cc-clips/lane-a-project-a/clip-1-a1b2c3d4-x.noext', name: 'clip-1-a1b2c3d4-x.noext', bytes: 2 };
const MB = 1024 * 1024;

/** A File that reports `size` without allocating it. */
const sized = (name: string, size: number, type = ''): File => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

/** The hook on its own, with the downscale injectable and a retry button per chip. */
function Harness({ files, downscale }: { files: File[]; downscale?: (f: File) => Promise<Blob> }): React.ReactNode {
  const s = useStagedImages(ID, downscale);
  return (
    <div>
      <button type="button" onClick={() => s.add(files)}>add</button>
      <ul>
        {s.images.map((i) => (
          <li key={i.key}>
            <span data-testid={`state-${i.file.name}`}>{i.state}</span>
            <span data-testid={`error-${i.file.name}`}>{i.error ?? ''}</span>
            <button type="button" onClick={() => s.retry(i.key)}>{`retry ${i.file.name}`}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const undecodable = (): void => {
  vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('not an image')));
};
const decodable = (): void => {
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 10, height: 10, close: () => {} }));
};

describe('F1: a declared picture with no usable extension that does not decode goes up as a document', () => {
  // The names the picture rule renames `<name>.<picture>`, with no usable
  // extension of their own, and the document name each gets instead.
  it.each([
    ['Makefile', 'image/png', 'Makefile.noext'],
    ['shot', 'image/jpeg', 'shot.noext'],
    ['photo.', 'image/webp', 'photo..noext'],
    ['x.t~t', 'image/png', 'x.t~t.noext'],
    [`x.${'a'.repeat(13)}`, 'image/jpeg', `x.${'a'.repeat(13)}.noext`],
  ])('%s (%s) is uploaded untouched as %s', async (name, type, docName) => {
    undecodable();
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const downscale = vi.fn().mockRejectedValue(new Error('not an image'));
    render(<Harness files={[new File(['not a picture'], name, { type })]} downscale={downscale} />);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId(`state-${docName}`)).toHaveTextContent('staged'));
    expect(upload).toHaveBeenCalledTimes(1);
    const sent = upload.mock.calls[0]![1] as File;
    expect(sent.name).toBe(docName);
    expect(new TextDecoder().decode(await sent.arrayBuffer())).toBe('not a picture');
  });

  it('a nameless clipboard picture that does not decode goes up as pasted-<ms>.noext', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    undecodable();
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const downscale = vi.fn().mockRejectedValue(new Error('not an image'));
    render(<Harness files={[new File(['junk'], '', { type: 'image/png' })]} downscale={downscale} />);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-pasted-1000.noext')).toHaveTextContent('staged'));
    expect((upload.mock.calls[0]![1] as File).name).toBe('pasted-1000.noext');
  });

  it('a retry of a chip that failed for a network reason still tries the picture first', async () => {
    decodable();
    const upload = vi.spyOn(api, 'upload').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(CLIP);
    const downscale = vi.fn().mockResolvedValue(new Blob(['small'], { type: 'image/png' }));
    render(<Harness files={[new File(['png'], 'Makefile', { type: 'image/png' })]} downscale={downscale} />);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-Makefile.png')).toHaveTextContent('failed'));
    fireEvent.click(screen.getByText('retry Makefile.png'));
    await waitFor(() => expect(screen.getByTestId('state-Makefile.png')).toHaveTextContent('staged'));
    expect((upload.mock.calls[1]![1] as File).name).toBe('Makefile.png');
  });
});

describe('F2: the retry of an over-limit fallback chip sends nothing', () => {
  it('says the too-large words again and makes no request', async () => {
    undecodable();
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const downscale = vi.fn().mockRejectedValue(new Error('not an image'));
    render(<><Harness files={[sized('photo.jfif', 20 * MB, 'image/jpeg')]} downscale={downscale} /><ToastHost /></>);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-photo.jfif')).toHaveTextContent('failed'));
    expect(upload).not.toHaveBeenCalled();
    const words = tooLargeText('photo.jfif', 20 * MB);
    expect(screen.getByTestId('error-photo.jfif')).toHaveTextContent(words);

    fireEvent.click(screen.getByText('retry photo.jfif'));
    // Retry really ran the attempt again: it put the chip back to uploading
    // with its error cleared (read before any microtask can settle it), and
    // the refusal then came back as a second toast, not a leftover.
    expect(screen.getByTestId('state-photo.jfif')).toHaveTextContent('uploading');
    expect(screen.getByTestId('error-photo.jfif').textContent).toBe('');
    await waitFor(() => expect(screen.getByTestId('state-photo.jfif')).toHaveTextContent('failed'));
    expect(screen.getByTestId('error-photo.jfif')).toHaveTextContent(words);
    expect(screen.getAllByRole('alert').filter((a) => a.textContent?.includes(words))).toHaveLength(2);
    expect(upload).not.toHaveBeenCalled();
    expect(downscale).toHaveBeenCalledTimes(1);
  });

  // F1 with F2: no usable extension, undecodable, and over the limit. Its
  // chip carries the document name it would be given, is refused in the
  // too-large words, and its Retry refuses again without a request.
  it('an undecodable declared picture with no usable extension, over the limit, is refused and its Retry sends nothing', async () => {
    undecodable();
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const downscale = vi.fn().mockRejectedValue(new Error('not an image'));
    const big = new File([new Uint8Array(20 * MB)], 'Makefile', { type: 'image/png' });
    render(<><Harness files={[big]} downscale={downscale} /><ToastHost /></>);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-Makefile.noext')).toHaveTextContent('failed'));
    const words = tooLargeText('Makefile.noext', 20 * MB);
    expect(screen.getByTestId('error-Makefile.noext')).toHaveTextContent(words);
    expect(upload).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('retry Makefile.noext'));
    expect(screen.getByTestId('state-Makefile.noext')).toHaveTextContent('uploading');
    await waitFor(() => expect(screen.getByTestId('state-Makefile.noext')).toHaveTextContent('failed'));
    expect(screen.getByTestId('error-Makefile.noext')).toHaveTextContent(words);
    expect(upload).not.toHaveBeenCalled();
    expect(downscale).toHaveBeenCalledTimes(1);
  });

  it('a plain document the picker handed over is still refused before its chip, as ever', async () => {
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    render(<><Harness files={[sized('big.zip', 20 * MB)]} /><ToastHost /></>);
    fireEvent.click(screen.getByText('add'));
    expect(await screen.findByRole('alert')).toHaveTextContent(tooLargeText('big.zip', 20 * MB));
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('F3: a re-encode no smaller than the original replaces it only over 2048 px', () => {
  it('uploads the original, as it arrived, when its re-encode is larger and the original fits', async () => {
    decodable();
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const original = sized('shot.png', 11.5 * MB, 'image/png');
    const bigger = new Blob([new Uint8Array(12.5 * MB)], { type: 'image/png' });
    render(<><Harness files={[original]} downscale={async () => bigger} /><ToastHost /></>);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-shot.png')).toHaveTextContent('staged'));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0]![1]).toBe(original);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the original when the re-encode is exactly as large', async () => {
    decodable();
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const original = new File([new Uint8Array(2 * MB)], 'shot.png', { type: 'image/png' });
    const same = new Blob([new Uint8Array(2 * MB)], { type: 'image/png' });
    render(<Harness files={[original]} downscale={async () => same} />);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-shot.png')).toHaveTextContent('staged'));
    expect(upload.mock.calls[0]![1]).toBe(original);
  });

  it('refuses, without "still" or "after shrinking", an original over the limit whose re-encode is larger still', async () => {
    decodable();
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const original = sized('shot.png', 13 * MB, 'image/png');
    const bigger = new Blob([new Uint8Array(14 * MB)], { type: 'image/png' });
    render(<><Harness files={[original]} downscale={async () => bigger} /><ToastHost /></>);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-shot.png')).toHaveTextContent('failed'));
    const said = screen.getByTestId('error-shot.png').textContent ?? '';
    expect(said).toBe(tooLargeText('shot.png', 13 * MB));
    expect(said).not.toMatch(/still|after shrinking/);
    expect(upload).not.toHaveBeenCalled();
  });

  // Review 6013 F3: the original is kept only when it is within 2048 px (or a
  // small PNG) AND its re-encode is not smaller. The bitmap mock gives the
  // ORIGINAL the size asked for (4000 x 3000 by default) and anything else (the
  // re-encode) `after` (2048 x 1536 by default).
  const decodableAs = (
    original: File,
    [w, h]: [number, number] = [4000, 3000],
    [afterW, afterH]: [number, number] = [2048, 1536],
  ): void => {
    vi.stubGlobal('createImageBitmap', vi.fn(async (src: Blob) => (
      src === original
        ? { width: w, height: h, close: () => {} }
        : { width: afterW, height: afterH, close: () => {} }
    )));
  };

  it('a picture over 2048 px goes up as its re-encode even when the re-encode is not smaller', async () => {
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const original = new File([new Uint8Array(2 * MB)], 'shot.png', { type: 'image/png' });
    decodableAs(original);
    const same = new Blob([new Uint8Array(2 * MB)], { type: 'image/png' });
    render(<Harness files={[original]} downscale={async () => same} />);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-shot.png')).toHaveTextContent('staged'));
    expect(upload).toHaveBeenCalledTimes(1);
    const sent = upload.mock.calls[0]![1] as File;
    expect(sent).not.toBe(original);
    expect(sent.name).toBe('shot.png');
    expect(sent.size).toBe(2 * MB);
  });

  it('a picture exactly 2048 px on its longest edge goes up as it arrived when its re-encode is not smaller', async () => {
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const original = new File([new Uint8Array(2 * MB)], 'shot.png', { type: 'image/png' });
    decodableAs(original, [2048, 1536]);
    const same = new Blob([new Uint8Array(2 * MB)], { type: 'image/png' });
    render(<Harness files={[original]} downscale={async () => same} />);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-shot.png')).toHaveTextContent('staged'));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0]![1]).toBe(original);
  });

  it('a tall picture over 2048 px, its short edge within it, goes up as its re-encode when that is not smaller', async () => {
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const original = new File([new Uint8Array(2 * MB)], 'shot.png', { type: 'image/png' });
    decodableAs(original, [1536, 4000], [1152, 2048]);
    const same = new Blob([new Uint8Array(2 * MB)], { type: 'image/png' });
    render(<Harness files={[original]} downscale={async () => same} />);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-shot.png')).toHaveTextContent('staged'));
    expect(upload).toHaveBeenCalledTimes(1);
    const sent = upload.mock.calls[0]![1] as File;
    expect(sent).not.toBe(original);
    expect(sent.name).toBe('shot.png');
    expect(sent.size).toBe(2 * MB);
  });

  it('a picture over 2048 px whose re-encode is larger and over the limit is refused in the plain words', async () => {
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const original = sized('shot.png', 13 * MB, 'image/png');
    decodableAs(original);
    const bigger = new Blob([new Uint8Array(14 * MB)], { type: 'image/png' });
    render(<Harness files={[original]} downscale={async () => bigger} />);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-shot.png')).toHaveTextContent('failed'));
    const said = screen.getByTestId('error-shot.png').textContent ?? '';
    expect(said).toBe(tooLargeText('shot.png', 14 * MB));
    expect(said).not.toMatch(/still|after shrinking/);
    expect(upload).not.toHaveBeenCalled();
  });

  it('says "still … after shrinking" only of a re-encode that really is smaller and still over', async () => {
    decodable();
    const upload = vi.spyOn(api, 'upload').mockResolvedValue(CLIP);
    const original = sized('shot.png', 20 * MB, 'image/png');
    const smaller = new Blob([new Uint8Array(13 * MB)], { type: 'image/png' });
    render(<Harness files={[original]} downscale={async () => smaller} />);
    fireEvent.click(screen.getByText('add'));
    await waitFor(() => expect(screen.getByTestId('state-shot.png')).toHaveTextContent('failed'));
    expect(screen.getByTestId('error-shot.png')).toHaveTextContent('shot.png is still 13.0 MB after shrinking');
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('the limit words derive from the one limit', () => {
  it('spells the limit as CLIP_MAX_BYTES gives it, byte for byte as before', async () => {
    const { uploadErrorText } = await import('../src/lib/refusalWords');
    expect(uploadErrorText('too-large')).toBe(`That file is too large — ${String(CLIP_MAX_BYTES / MB)} MB is the limit.`);
    expect(uploadErrorText('too-large')).toBe('That file is too large — 12 MB is the limit.');
  });

  it('follows the constant: a different limit is a different sentence', async () => {
    vi.resetModules();
    vi.doMock('../../shared/api', async (orig) => ({ ...(await orig<typeof import('../../shared/api')>()), CLIP_MAX_BYTES: 20 * MB }));
    const { uploadErrorText } = await import('../src/lib/refusalWords');
    expect(uploadErrorText('too-large')).toBe('That file is too large — 20 MB is the limit.');
  });

  // One owner of the megabyte words: the composer's own refusals say the very
  // number the table does, from the same formatter.
  it('the composer refusals follow the same constant', async () => {
    vi.resetModules();
    vi.doMock('../../shared/api', async (orig) => ({ ...(await orig<typeof import('../../shared/api')>()), CLIP_MAX_BYTES: 20 * MB }));
    const hook = await import('../src/session/useAttachImage');
    expect(hook.tooLargeText('x.zip', 30 * MB)).toBe('x.zip is 30.0 MB — 20 MB per file is the limit');
    expect(hook.stillTooLargeText('x.png', 30 * MB)).toBe('x.png is still 30.0 MB after shrinking — 20 MB per file is the limit');
  });
});
