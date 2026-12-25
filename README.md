# DJHDEV landing page

The landing page is `index.html`. Demo entries live in `catalog.js`; the layout and rendering are in `styles.css` and `app.js`.

## Add a demo

Copy an object inside `window.DJHDEV_CATALOG` in `catalog.js` and set:

- `id`: a unique short name
- `title`, `subtitle`, `description`: text shown on the card and featured panel
- `category`: `Games` or `Tools`
- `href`: the demo URL
- `enabled`: `true` to show it, `false` to hide it
- `featured`: set one item to `true` for the large top feature
- `art`: `racing`, `skidpan`, `tetris`, or `phones` for the matching built-in cover illustration
- `image`: optional local screenshot path, such as `images/my-demo.jpg`; leave empty to use the illustration

Keep screenshot files in an `images/` folder beside these files. Only enabled entries appear in search and category filters. Keep one enabled item marked as featured.

## Skid Pan demo

The top-down 3D driving sandbox lives in `skid-pan.html`. Rendering and controls are in `skid-pan.js`; the planar rear-wheel-drive model and swappable lateral tyre curves are in `skid-pan-physics.js`. The current Pacejka option is a simplified Magic Formula curve intended as a starting point for later load sensitivity, combined slip, and suspension work.

## Reusable vehicle physics

`vehicle-physics.js` is a dependency-free component model used by `highway-drive.html`. It publishes `window.HighwayVehiclePhysics` with `Engine`, `TorqueCurve`, `Gearbox`, `Suspension`, `Damper`, `Tyre`, `Brake`, `BoxCollider`, and `Vehicle` classes. Load it before a scene adapter, then construct `Vehicle` with SI-unit dimensions and tunable components. Call `vehicle.step(dt, { throttle, brake, steer })`; it returns chassis position, speed, engine RPM, gear and interpolated steer angle, and `vehicle.wheels` contains four independent suspension, tyre, brake and wheel spin states. Current defaults match the highway car: 1,450 kg, 2.64 m wheelbase, 1.96 m track, and 0.65 m ride height.
