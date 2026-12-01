import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findAsset, parseAssetPath, serveAsset } from '../../../src/main/assets';
import { assetUrl } from '../../../src/shared/paths';

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'itzli-assets-'));
});
afterEach(async () => rm(directory, { force: true, recursive: true }));

describe('local media', () => {
  it('decodes an absolute path exactly once and normalizes it before validating the extension', () => {
    expect(parseAssetPath(assetUrl('/tmp/./folder/../żółć # %2F.jpg'))).toBe('/tmp/żółć # %2F.jpg');
    expect(parseAssetPath(assetUrl('relative.png'))).toBeNull();
    expect(parseAssetPath(assetUrl('/tmp/text.md'))).toBeNull();
    expect(parseAssetPath(assetUrl('/tmp/null\0.jpg'))).toBeNull();
    expect(parseAssetPath('itzli-asset://local/%2Ftmp%2Fbad%.png')).toBeNull();
    expect(parseAssetPath('itzli-asset://remote/%2Ftmp%2Ffile.png')).toBeNull();
    expect(parseAssetPath('itzli-asset://local//tmp/file.png')).toBeNull();
    expect(parseAssetPath('itzli-asset://local/%2Ftmp%2Ffile.png?x=1')).toBeNull();
  });

  it('serves a regular file with the media content type and rejects non-media targets', async () => {
    const path = join(directory, 'screen #1.PNG');
    const secret = join(directory, 'notes.txt');
    const link = join(directory, 'link.png');
    await writeFile(path, 'image fixture');
    await writeFile(secret, 'secret');
    await symlink(secret, link);
    await mkdir(join(directory, 'folder.png'));

    const response = await serveAsset(new Request(assetUrl(path)));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(await response.text()).toBe('image fixture');
    for (const name of [secret, link, join(directory, 'folder.png'), join(directory, 'missing.png')]) {
      expect((await serveAsset(new Request(assetUrl(name)))).status).toBe(404);
    }
    const post = await serveAsset(new Request(assetUrl(path), { method: 'POST' }));
    expect(post.status).toBe(405);
  });

  it('streams requested byte ranges and reports unsatisfiable ranges', async () => {
    const path = join(directory, 'movie.webm');
    const url = assetUrl(path);
    await writeFile(path, '0123456789');

    const closed = await serveAsset(new Request(url, { headers: { Range: 'bytes=2-4' } }));
    expect(closed.status).toBe(206);
    expect(closed.headers.get('Content-Range')).toBe('bytes 2-4/10');
    expect(closed.headers.get('Content-Length')).toBe('3');
    expect(await closed.text()).toBe('234');

    const suffix = await serveAsset(new Request(url, { headers: { Range: 'bytes=-2' } }));
    expect(suffix.status).toBe(206);
    expect(await suffix.text()).toBe('89');

    const open = await serveAsset(new Request(url, { headers: { Range: 'bytes=7-' } }));
    expect(open.status).toBe(206);
    expect(await open.text()).toBe('789');

    const unsatisfiable = await serveAsset(new Request(url, { headers: { Range: 'bytes=10-' } }));
    expect(unsatisfiable.status).toBe(416);
    expect(unsatisfiable.headers.get('Content-Range')).toBe('bytes */10');

    const head = await serveAsset(new Request(url, { method: 'HEAD' }));
    expect(head.status).toBe(200);
    expect(head.headers.get('Accept-Ranges')).toBe('bytes');
    expect(head.headers.get('Content-Length')).toBe('10');
    expect(head.body).toBeNull();
  });

  it('prefers the document folder and searches at most three levels deep', async () => {
    const doc = join(directory, 'note.md');
    const local = join(directory, 'picture.png');
    const nearest = join(directory, 'a', 'picture.png');
    const deepDirectory = join(directory, 'a', 'b', 'c', 'd');
    await mkdir(deepDirectory, { recursive: true });
    await writeFile(local, '');
    await writeFile(nearest, '');
    await writeFile(join(deepDirectory, 'deep.png'), '');
    await symlink(deepDirectory, join(directory, 'linked'));
    expect(await findAsset(doc, 'picture.png')).toBe(local);
    await rm(local);
    expect(await findAsset(doc, 'picture.png')).toBe(nearest);
    expect(await findAsset(doc, 'deep.png')).toBeNull();
    expect(await findAsset(doc, '../picture.png')).toBeNull();
  });
});
