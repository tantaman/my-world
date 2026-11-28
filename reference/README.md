# Reference photographs

Real photographs to set the look against (`npm run look`, tools/look.mjs).

- `hikes/<hike>.jpg`: the photo a hike was imported from (`npm run hike`),
  as a JPEG with its EXIF: where it was taken, which way, at what hour, how
  wide the lens saw, and how it was exposed. A phone's own JPEG export keeps
  all of that.
- `hikes/<hike>/photo-<k>.jpg`: another photo taken on the walk, numbered as
  in the hike's `photos`.
- `metro/<station>.jpg`, `metro/<station>-mezzanine.jpg`: a Metro station
  under the street, down its platform or from its mezzanine
  (`npm run look -- metro:dupont-circle:mezzanine`). Or `--ref` a photograph
  kept anywhere: the stations' look was set against two on Wikimedia Commons
  (src/metro/README.md says which).

They're yours. Their EXIF says where and when you were; the hikes in
src/world/hikes.js already say where. Commit them if you're happy for that to
be in the repository's history, or keep them out of it and only on the
machines you run the tool on.
