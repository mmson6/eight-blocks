# 0009 Our own small map, addresses from the Census

December 2026. Accepted. The tiles are Mike’s to choose (`NEXT_PUBLIC_MAP_TILES_URL`, `NEXT_PUBLIC_MAP_CREDIT`).

**What.** The map is about 200 lines: tiles, pins, dragging, a list beside it that says the same. An address becomes a place with the geocoder of the US Census, and if it is silent with the middle of its ZIP.

**Why.** A map library is larger than the page it stands on, and the companies behind them count every visitor. Sixty pins need neither. The Census asks for no key and no money.

**We also looked at** Mapbox, Google Maps and MapLibre.

**What follows.** No route on our page: “Directions” opens the map of the phone. Without tiles the pins stand on a plain ground, and the list is complete.
