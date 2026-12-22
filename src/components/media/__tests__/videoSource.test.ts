import { canEmbedVideo, embedHtml, videoSource } from '../VideoEmbed';

describe('videoSource', () => {
  it('plays YouTube links in the app; Shorts are vertical', () => {
    expect(videoSource('https://youtu.be/NXvl8XvYwDw')).toEqual({ kind: 'youtube', id: 'NXvl8XvYwDw', vertical: false });
    expect(videoSource('https://www.youtube.com/watch?v=NXvl8XvYwDw&t=3')).toEqual({ kind: 'youtube', id: 'NXvl8XvYwDw', vertical: false });
    expect(videoSource('https://youtube.com/shorts/NXvl8XvYwDw')).toEqual({ kind: 'youtube', id: 'NXvl8XvYwDw', vertical: true });
  });

  it('plays direct https video files; other links open outside', () => {
    expect(videoSource('https://cdn.example.org/a/b.mp4?sig=1')).toEqual({ kind: 'file', url: 'https://cdn.example.org/a/b.mp4?sig=1' });
    expect(videoSource('http://cdn.example.org/b.mp4')).toBeNull();
    expect(videoSource('https://vimeo.com/123')).toBeNull();
    expect(videoSource('')).toBeNull();
  });

  it('without the native player (old build / tests) the app falls back to the link', () => {
    expect(canEmbedVideo()).toBe(false);
  });

  it('carries the position into the player page', () => {
    expect(embedHtml({ kind: 'youtube', id: 'NXvl8XvYwDw', vertical: false }, 42.7)).toContain('"start":42');
    expect(embedHtml({ kind: 'file', url: 'https://x.org/v.mp4' }, 10)).toContain('v.currentTime=10');
  });
});
