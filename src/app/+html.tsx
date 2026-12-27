import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { PropsWithChildren } from "react";
import { useEffect } from "react";

export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } =
    useServerDocumentContext();

  // The icon-font @font-face is injected by Expo SSR into
  // <style id="expo-generated-fonts">. Default font-display is "auto", which
  // makes browsers show blank boxes (invisible text) during the font load
  // block period. Force "swap" so icons render immediately and swap in once
  // the font is ready.
  useEffect(() => {
    try {
      const styleEl = document.getElementById("expo-generated-fonts") as HTMLStyleElement | null;
      if (styleEl?.sheet) {
        const rules = styleEl.sheet.cssRules;
        for (let i = 0; i < rules.length; i++) {
          const rule = rules[i] as { style?: { fontFamily?: string; fontDisplay?: string } };
          if (
            rule.style?.fontFamily?.replace(/"/g, "") === "ionicons" &&
            rule.style.fontDisplay !== "swap"
          ) {
            rule.style.fontDisplay = "swap";
          }
        }
      }
    } catch {}
  }, []);

  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <ScrollViewStyleReset />
        <link rel="apple-touch-icon" href="/apple-touch-icon-v2.png" />
        <style>{`
          #home-balance-eye:focus-visible {
            outline: 2px solid #3b82f6;
            outline-offset: 2px;
            border-radius: 12px;
          }
          #transactions-scroll {
            scrollbar-width: none;
            -ms-overflow-style: none;
          }
          #transactions-scroll::-webkit-scrollbar {
            display: none;
            width: 0;
            height: 0;
          }
        `}</style>
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
