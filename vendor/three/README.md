# three.js, trimmed for Skilldex

`skilldex-three.min.js` is three.js 0.187.0 reduced to the classes the star map uses, plus `OrbitControls`, in one
minified file (about 140 KB compressed, against about 430 KB for the full library). `entry.js` lists what is kept.
three.js is MIT licensed; see `LICENSE`.

The site itself has no build step. This one file is rebuilt by hand, only when the star map starts using a class
that is not in `entry.js` or when three.js is upgraded:

```bash
mkdir /tmp/three-build && cd /tmp/three-build
npm init -y && npm install three@0.187.0 esbuild
cp <repo>/vendor/three/entry.js .
npx esbuild entry.js --bundle --format=esm --minify --target=es2020 --legal-comments=none \
  --banner:js="/*! three.js 0.187.0 (the parts Skilldex uses, with OrbitControls) | MIT License | Copyright 2010-2026 Three.js Authors | built with: see vendor/three/README.md */" \
  --outfile=skilldex-three.min.js
cp skilldex-three.min.js <repo>/vendor/three/
```

Then add 1 to the number after `?v=` on the `modulepreload` line in `index.html` and in `SKY.lib` in `app.js`.
