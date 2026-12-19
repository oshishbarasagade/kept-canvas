"use client";

import dynamic from "next/dynamic";

// Everything depends on IndexedDB and canvas, so it only runs in the browser.
export const Loader = dynamic(() => import("./App").then((m) => m.App), { ssr: false });
