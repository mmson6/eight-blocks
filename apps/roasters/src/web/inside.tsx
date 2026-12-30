import { SITE } from "@eightblocks/phone/api/site";
import { useLook } from "@eightblocks/phone/look/look";
import { useImperativeHandle, useRef } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import type { InsideProps } from "./inside.types";

/** Our website leaves its own frame away then: the name of the shop and the menu are those of the app (apps/web, `[data-in-app]`). */
const IN_APP =
  "(function f(){var d=document.documentElement;if(d)d.setAttribute('data-in-app','');else requestAnimationFrame(f)})();true;";
const FILE = /\.(csv|pdf|zip|xlsx|ics)(\?|$)|\/csv(\?|$)/i;

export function Inside({ url, onOther, onFile, onMove, onLost, waits, page }: InsideProps) {
  const { c } = useLook();
  const view = useRef<WebView>(null);
  useImperativeHandle(page, () => ({
    back: () => view.current?.goBack(),
    again: () => view.current?.reload(),
  }));
  const ours = new URL(SITE).host;
  const isOurs = (to: string) => {
    try {
      return new URL(to).host === ours;
    } catch {
      return false;
    }
  };
  return (
    <WebView
      ref={view}
      source={{ uri: url }}
      style={{ flex: 1, backgroundColor: c.page }}
      injectedJavaScriptBeforeContentLoaded={IN_APP}
      injectedJavaScript={IN_APP}
      allowsBackForwardNavigationGestures
      // A page that wants a window of its own opens in this one.
      setSupportMultipleWindows={false}
      pullToRefreshEnabled
      // Whoever has photos of a paper takes them right here.
      mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
      startInLoadingState
      renderLoading={() => <View style={{ position: "absolute", inset: 0 }}>{waits}</View>}
      onShouldStartLoadWithRequest={({ url: to, isTopFrame }) => {
        // What a page embeds, like the form of Stripe, is its own business.
        if (isTopFrame === false || to.startsWith("about:")) return true;
        if (!/^https?:/.test(to) || !isOurs(to)) {
          onOther(to);
          return false;
        }
        if (FILE.test(to)) {
          onFile(to);
          return false;
        }
        return true;
      }}
      onFileDownload={({ nativeEvent }) => onFile(nativeEvent.downloadUrl)}
      onNavigationStateChange={(now) => onMove({ url: now.url, canGoBack: now.canGoBack })}
      onError={onLost}
      onHttpError={({ nativeEvent }) => {
        if (nativeEvent.statusCode >= 500) onLost();
      }}
      // The phone has closed it to have room for something else.
      onContentProcessDidTerminate={() => view.current?.reload()}
      onRenderProcessGone={onLost}
    />
  );
}
