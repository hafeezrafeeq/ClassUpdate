# Landing page animation dependencies

The deployable ESM bundle and scroll styles are checked in so local startup stays offline. Third-party notices are embedded in runtime.mjs. The source entry imports GSAP, Locomotive Scroll and the small native animation build of Motion. The latter only brings in the DOM animation code we use.

To refresh in an isolated directory, copy entry.mjs and run

```sh
npm install --no-audit --no-fund --ignore-scripts --save-exact esbuild@0.25.12 gsap@3.15.1 locomotive-scroll@5.1.2 motion@15.0.2
node_modules/.bin/esbuild entry.mjs --bundle --minify --format=esm --target=es2020 --legal-comments=inline --outfile=runtime.mjs
```

Preserve all upstream license notices, including those for Lenis, Framer Motion, motion-dom and motion-utils. Copy the resulting module and locomotive-scroll/dist/locomotive-scroll.css into this directory as runtime.mjs and scroll.css. Do not copy node_modules.
