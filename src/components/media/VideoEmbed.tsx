/**
 * A video played inside the app, in a WebView: a YouTube video through the
 * IFrame player, or a direct video file (https://….mp4) through <video>.
 *
 * The WebView is a native module that exists only from the build that added it
 * (1.2.0). On an older build that receives this JS over the air, and on web,
 * `canEmbedVideo` is false and callers fall back to opening the link — the
 * module is required lazily so its import never runs where it isn't installed.
 */
import { forwardRef, useImperativeHandle, useRef } from 'react';
import { Linking, Platform, TurboModuleRegistry, type StyleProp, type ViewStyle } from 'react-native';

import { youtubeId } from '@/api/popups';

type WebViewModule = typeof import('react-native-webview');

let mod: WebViewModule | null | undefined;
function webview(): WebViewModule | null {
  if (mod !== undefined) return mod;
  mod = null;
  if (Platform.OS === 'web') return mod;
  try {
    if (TurboModuleRegistry.get('RNCWebViewModule')) mod = require('react-native-webview') as WebViewModule;
  } catch {
    mod = null;
  }
  return mod;
}

export function canEmbedVideo(): boolean {
  return webview() != null;
}

export type VideoSource = { kind: 'youtube'; id: string; vertical: boolean } | { kind: 'file'; url: string };

const FILE_RE = /^https:\/\/\S+\.(mp4|m4v|webm|mov|m3u8)(\?\S*)?$/i;

/** What a link plays as here, or null when it can only be opened outside. */
export function videoSource(url: string | null | undefined): VideoSource | null {
  if (!url) return null;
  const id = youtubeId(url);
  if (id) return { kind: 'youtube', id, vertical: /\/shorts\//i.test(url) };
  if (FILE_RE.test(url)) return { kind: 'file', url };
  return null;
}

/** The page the WebView loads; its origin is ours so YouTube accepts the embed. */
const ORIGIN = 'https://almahajja.app';

const HEAD = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#p{position:absolute;top:0;left:0;width:100%;height:100%}</style></head><body>`;
const POST = `function post(m){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(m))}`;

export function embedHtml(src: VideoSource, start = 0): string {
  const at = Math.max(0, Math.floor(start));
  if (src.kind === 'file') {
    return `${HEAD}<video id="p" src=${JSON.stringify(src.url)} controls autoplay playsinline controlsList="nodownload nofullscreen" disablePictureInPicture></video><script>${POST}
var v=document.getElementById('p');v.addEventListener('loadedmetadata',function(){if(${at}>0)v.currentTime=${at}});
v.addEventListener('error',function(){post({error:'file'})});setInterval(function(){post({t:v.currentTime})},1000);
window.pauseVideo=function(){v.pause()};</script></body></html>`;
  }
  const vars = JSON.stringify({ autoplay: 1, playsinline: 1, start: at, rel: 0, fs: 0, modestbranding: 1, iv_load_policy: 3, cc_load_policy: 0, hl: 'ar', origin: ORIGIN });
  return `${HEAD}<div id="p"></div><script>${POST}
var player;var s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';s.onerror=function(){post({error:'load'})};document.head.appendChild(s);
// YouTube's automatic subtitles are often wrong for Arabic speech: keep them off.
function noCc(p){try{p.unloadModule('cc');p.unloadModule('captions');p.setOption('captions','track',{})}catch(x){}}
function onYouTubeIframeAPIReady(){player=new YT.Player('p',{width:'100%',height:'100%',videoId:${JSON.stringify(src.id)},playerVars:${vars},
events:{onReady:function(e){noCc(e.target);e.target.playVideo()},onApiChange:function(e){noCc(e.target)},onStateChange:function(e){if(e.data===1)noCc(e.target)},onError:function(e){post({error:e.data})}}});
setInterval(function(){if(player&&player.getCurrentTime){post({t:player.getCurrentTime()})}},1000)}
window.pauseVideo=function(){player&&player.pauseVideo&&player.pauseVideo()};</script></body></html>`;
}

export type VideoEmbedHandle = { pause: () => void };

type Props = {
  source: VideoSource;
  /** Seconds to start from (carries the position into full screen and back). */
  start?: number;
  style?: StyleProp<ViewStyle>;
  onTime?: (t: number) => void;
  onError?: () => void;
};

const ALLOWED = /^(about:blank|https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com|almahajja\.app)\/(embed|iframe_api|s\/|$))/;

export const VideoEmbed = forwardRef<VideoEmbedHandle, Props>(function VideoEmbed({ source, start = 0, style, onTime, onError }, ref) {
  const view = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  useImperativeHandle(ref, () => ({ pause: () => view.current?.injectJavaScript('window.pauseVideo&&window.pauseVideo();true;') }), []);
  const m = webview();
  if (!m) return null;
  const WebView = m.WebView;
  return (
    <WebView
      ref={view as never}
      style={[{ backgroundColor: '#000' }, style]}
      source={{ html: embedHtml(source, start), baseUrl: ORIGIN }}
      originWhitelist={['*']}
      javaScriptEnabled
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      setSupportMultipleWindows={false}
      allowsFullscreenVideo={false}
      bounces={false}
      scrollEnabled={false}
      onMessage={(e) => {
        try {
          const msg = JSON.parse(e.nativeEvent.data) as { t?: number; error?: unknown };
          if (typeof msg.t === 'number') onTime?.(msg.t);
          if (msg.error != null) onError?.();
        } catch {
          // Not ours.
        }
      }}
      onError={() => onError?.()}
      // Taps on YouTube's own links (title, logo, «watch on YouTube») leave the player: open them outside.
      onShouldStartLoadWithRequest={(r) => {
        if (r.isTopFrame === false || ALLOWED.test(r.url) || (source.kind === 'file' && r.url === source.url)) return true;
        void Linking.openURL(r.url).catch(() => {});
        return false;
      }}
    />
  );
});
