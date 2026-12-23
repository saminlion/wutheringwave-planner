import { describe, it, expect, afterEach } from 'vitest';
import { hideBrokenImages, letterPicture } from '@/utils/brokenImages';

describe('a picture that does not load', () => {
  hideBrokenImages(document);
  afterEach(() => { document.body.innerHTML = ''; });
  const img = (attrs) => { document.body.innerHTML = `<div><img src="https://gone.example/a.png" ${attrs}></div>`; return document.querySelector('img'); };

  it('a portrait turns into the first letter of the name', () => {
    const el = img('data-name="Groza"');
    el.dispatchEvent(new Event('error'));
    expect(el.src).toBe(letterPicture('Groza'));
    expect(decodeURIComponent(el.src)).toContain('>G</text>');
    expect(el.dataset.broken).toBeUndefined();
  });
  it('anything else is hidden, and shown again when a new address loads', () => {
    const el = img('');
    el.dispatchEvent(new Event('error'));
    expect(el.dataset.broken).toBe('');
    el.dispatchEvent(new Event('load'));
    expect(el.dataset.broken).toBeUndefined();
  });
  it('a letter that cannot be drawn doesn’t start over and over', () => {
    const el = img('data-name="Groza"');
    el.dispatchEvent(new Event('error'));
    el.dispatchEvent(new Event('error'));
    expect(el.dataset.broken).toBe('');
  });
  it('a name is never markup', () => {
    expect(decodeURIComponent(letterPicture('<script>'))).not.toContain('<<');
    expect(decodeURIComponent(letterPicture('산화'))).toContain('>산</text>');
  });
});
