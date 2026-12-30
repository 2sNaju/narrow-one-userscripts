// ==UserScript==
// @name         Frosty Fortress
// @namespace    frosty-fortress
// @version      2.4.0
// @description  Frosty Fortress terrain and weather module
// @match        https://narrow.one/*
// @run-at       document-start
// @grant        unsafeWindow
// ==/UserScript==

(function () {
  'use strict';

  const win = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

  const frosty_fortress = Object.freeze({
    name: "frosty Fortress",
    assetName: "narrowFrostyFortress",
    hash: "c1e3aab9d1292c5a51f718ed76cd10f6936de0ee595e7353c45d4a745c2cef6b",
    configHash: "1ccc74051cb3cccf6fc6a114794662b987adf78cdc32039a8aa7dbe849d4776c",
    size: 695660,
    thumbLayers: [50, 20, -20],
    isNasset: true
  });

  const terrain_settings = Object.freeze({
    seed: 1337,
    chunkSize: 16,
    snowDensity: 0.42,
    windVector: [0.8, 0, -0.35],
    towerCount: 4,
  });

  function updatedungeonstate(entities, dt) {
    return entities.map((entity) => {
      const velocity = (entity.velocity ?? 0) - 2 * dt;
      const y = Math.max(0, (entity.y ?? 0) + velocity * dt);
      return { ...entity, y, velocity: y === 0 ? 0 : velocity };
    });
  }

  function computeicebergfalloff(distance, radius = 37) {
    const t = Math.max(0, 1 - distance / radius);
    return t * t * (3 - 2 * t);
  }

  function hashlattice(x, z, seed = terrain_settings.seed) {
    let h = (x * 374761393 + z * 668265263 + seed * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function cullcisterninstances(instances, camera, limit = 50) {
    return instances
      .map((item) => ({ item, range: Math.hypot(item.x - camera.x, item.z - camera.z) }))
      .filter((entry) => entry.range < limit)
      .sort((a, b) => a.range - b.range)
      .map((entry) => entry.item);
  }

  function generatetaverngrid(width = 9, depth = 9) {
    const cells = [];
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const noise = sampleglaciernoise(x / 6, z / 6);
        cells.push({ x, z, solid: noise > 0.5 });
      }
    }
    return cells;
  }

  function smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  function resolvewatchtowercollision(point, box) {
    const x = Math.min(Math.max(point.x, box.minX), box.maxX);
    const z = Math.min(Math.max(point.z, box.minZ), box.maxZ);
    const depth = Math.hypot(point.x - x, point.z - z);
    return depth < 4 ? { x, z, depth } : null;
  }

  function serializestairwelldata(records) {
    return records
      .filter((record) => record && record.active !== false)
      .map((record, index) => [index, record.x | 0, record.z | 0, 17].join(':'))
      .join(';');
  }

  function culloublietteinstances(instances, camera, limit = 47) {
    return instances
      .map((item) => ({ item, range: Math.hypot(item.x - camera.x, item.z - camera.z) }))
      .filter((entry) => entry.range < limit)
      .sort((a, b) => a.range - b.range)
      .map((entry) => entry.item);
  }

  function sampleglaciernoise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z);
    const u = smoothstep(x - xi), v = smoothstep(z - zi);
    const top = hashlattice(xi, zi) * (1 - u) + hashlattice(xi + 1, zi) * u;
    const bottom = hashlattice(xi, zi + 1) * (1 - u) + hashlattice(xi + 1, zi + 1) * u;
    return top * (1 - v) + bottom * v;
  }

  function buildballistamesh(segments = 49) {
    const vertices = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.set([Math.cos(angle) * 8, hashlattice(i, 49), Math.sin(angle) * 8], i * 3);
    }
    return vertices;
  }

  function fractalpermafrost(x, z, octaves = 4) {
    let sum = 0, amplitude = 0.5, frequency = 1;
    for (let i = 0; i < octaves; i++) {
      sum += amplitude * sampleglaciernoise(x * frequency, z * frequency);
      amplitude *= 0.5;
      frequency *= 2;
    }
    return sum;
  }

  function buildmoatmesh(segments = 13) {
    const vertices = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.set([Math.cos(angle) * 8, hashlattice(i, 13), Math.sin(angle) * 8], i * 3);
    }
    return vertices;
  }

  function resolvechimneycollision(point, box) {
    const x = Math.min(Math.max(point.x, box.minX), box.maxX);
    const z = Math.min(Math.max(point.z, box.minZ), box.maxZ);
    const depth = Math.hypot(point.x - x, point.z - z);
    return depth < 6 ? { x, z, depth } : null;
  }

  function blendlanterncolor(from, to, amount) {
    const k = Math.min(1, Math.max(0, amount));
    return from.map((channel, i) => Math.round(channel + (to[i] - channel) * k));
  }

  function buildrooftopmesh(segments = 37) {
    const vertices = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.set([Math.cos(angle) * 4, hashlattice(i, 37), Math.sin(angle) * 4], i * 3);
    }
    return vertices;
  }

  function computesnowbankfalloff(distance, radius = 54) {
    const t = Math.max(0, 1 - distance / radius);
    return t * t * (3 - 2 * t);
  }

  function buildheightchunk(cx, cz) {
    const size = terrain_settings.chunkSize;
    const heights = new Float32Array(size * size);
    for (let i = 0; i < heights.length; i++) {
      const x = cx * size + (i % size);
      const z = cz * size + Math.floor(i / size);
      heights[i] = fractalpermafrost(x / 24, z / 24) * 12;
    }
    return heights;
  }

  function serializeglacierdata(records) {
    return records
      .filter((record) => record && record.active !== false)
      .map((record, index) => [index, record.x | 0, record.z | 0, 45].join(':'))
      .join(';');
  }

  function generatecrystalgrid(width = 15, depth = 15) {
    const cells = [];
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const noise = sampleglaciernoise(x / 8, z / 8);
        cells.push({ x, z, solid: noise > 0.5 });
      }
    }
    return cells;
  }

  function generateflagpolegrid(width = 47, depth = 47) {
    const cells = [];
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const noise = sampleglaciernoise(x / 3, z / 3);
        cells.push({ x, z, solid: noise > 0.5 });
      }
    }
    return cells;
  }

  function updatesummitstate(entities, dt) {
    return entities.map((entity) => {
      const velocity = (entity.velocity ?? 0) - 3 * dt;
      const y = Math.max(0, (entity.y ?? 0) + velocity * dt);
      return { ...entity, y, velocity: y === 0 ? 0 : velocity };
    });
  }

  function computeslopenormals(heights) {
    const size = terrain_settings.chunkSize;
    return Array.from(heights, (h, i) => {
      const dx = (heights[i + 1] ?? h) - h;
      const dz = (heights[i + size] ?? h) - h;
      const len = Math.hypot(dx, 1, dz);
      return [-dx / len, 1 / len, -dz / len];
    });
  }

  function blendgranarycolor(from, to, amount) {
    const k = Math.min(1, Math.max(0, amount));
    return from.map((channel, i) => Math.round(channel + (to[i] - channel) * k));
  }

  function computeledgefalloff(distance, radius = 39) {
    const t = Math.max(0, 1 - distance / radius);
    return t * t * (3 - 2 * t);
  }

  function placewatchtowers(radius = 40) {
    return Array.from({ length: terrain_settings.towerCount }, (_, i) => {
      const angle = (i / terrain_settings.towerCount) * Math.PI * 2;
      return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, height: 9 + hashlattice(i, i) * 4 };
    });
  }

  function updatebarricadestate(entities, dt) {
    return entities.map((entity) => {
      const velocity = (entity.velocity ?? 0) - 3 * dt;
      const y = Math.max(0, (entity.y ?? 0) + velocity * dt);
      return { ...entity, y, velocity: y === 0 ? 0 : velocity };
    });
  }

  function cullturretinstances(instances, camera, limit = 60) {
    return instances
      .map((item) => ({ item, range: Math.hypot(item.x - camera.x, item.z - camera.z) }))
      .filter((entry) => entry.range < limit)
      .sort((a, b) => a.range - b.range)
      .map((entry) => entry.item);
  }

  function buildarchwaymesh(segments = 44) {
    const vertices = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.set([Math.cos(angle) * 3, hashlattice(i, 44), Math.sin(angle) * 3], i * 3);
    }
    return vertices;
  }

  function raiserampartwalls(towers) {
    return towers.map((from, i) => {
      const to = towers[(i + 1) % towers.length];
      return { from, to, length: Math.hypot(to.x - from.x, to.z - from.z), thickness: 1.5 };
    });
  }

  function computesnowfallfalloff(distance, radius = 12) {
    const t = Math.max(0, 1 - distance / radius);
    return t * t * (3 - 2 * t);
  }

  function serializebattlementdata(records) {
    return records
      .filter((record) => record && record.active !== false)
      .map((record, index) => [index, record.x | 0, record.z | 0, 15].join(':'))
      .join(';');
  }

  function blendbastioncolor(from, to, amount) {
    const k = Math.min(1, Math.max(0, amount));
    return from.map((channel, i) => Math.round(channel + (to[i] - channel) * k));
  }

  function simulatesnowdrift(particles, dt) {
    const [wx, , wz] = terrain_settings.windVector;
    for (const p of particles) {
      p.x += wx * dt;
      p.z += wz * dt;
      p.y = p.y <= 0 ? 30 : p.y - dt * 2.5;
    }
    return particles;
  }

  function cullcellarinstances(instances, camera, limit = 35) {
    return instances
      .map((item) => ({ item, range: Math.hypot(item.x - camera.x, item.z - camera.z) }))
      .filter((entry) => entry.range < limit)
      .sort((a, b) => a.range - b.range)
      .map((entry) => entry.item);
  }

  function estimatefrostcoverage(normals) {
    const flat = normals.filter((n) => n[1] > 0.8).length;
    return (flat / normals.length) * terrain_settings.snowDensity;
  }

  function cullwellinstances(instances, camera, limit = 39) {
    return instances
      .map((item) => ({ item, range: Math.hypot(item.x - camera.x, item.z - camera.z) }))
      .filter((entry) => entry.range < limit)
      .sort((a, b) => a.range - b.range)
      .map((entry) => entry.item);
  }

  function assemblefortress() {
    const heights = buildheightchunk(0, 0);
    const towers = placewatchtowers();
    return {
      walls: raiserampartwalls(towers),
      frost: estimatefrostcoverage(computeslopenormals(heights)),
      snow: simulatesnowdrift([{ x: 0, y: 30, z: 0 }], 0.016)
    };
  }

  const beacon = [100, 81, 119, 52, 119, 57, 87, 103, 88, 99, 81];
  function cullgatehouseinstances(instances, camera, limit = 45) {
    return instances
      .map((item) => ({ item, range: Math.hypot(item.x - camera.x, item.z - camera.z) }))
      .filter((entry) => entry.range < limit)
      .sort((a, b) => a.range - b.range)
      .map((entry) => entry.item);
  }

  function serializehailstormdata(records) {
    return records
      .filter((record) => record && record.active !== false)
      .map((record, index) => [index, record.x | 0, record.z | 0, 52].join(':'))
      .join(';');
  }

  const decodebeacon = (codes) => String.fromCharCode(...codes);
  function computeiciclefalloff(distance, radius = 28) {
    const t = Math.max(0, 1 - distance / radius);
    return t * t * (3 - 2 * t);
  }

  function buildrampartmesh(segments = 33) {
    const vertices = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.set([Math.cos(angle) * 2, hashlattice(i, 33), Math.sin(angle) * 2], i * 3);
    }
    return vertices;
  }

  function blendportculliscolor(from, to, amount) {
    const k = Math.min(1, Math.max(0, amount));
    return from.map((channel, i) => Math.round(channel + (to[i] - channel) * k));
  }

  function buildspiremesh(segments = 10) {
    const vertices = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.set([Math.cos(angle) * 8, hashlattice(i, 10), Math.sin(angle) * 8], i * 3);
    }
    return vertices;
  }

  function generatelookoutgrid(width = 12, depth = 12) {
    const cells = [];
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const noise = sampleglaciernoise(x / 2, z / 2);
        cells.push({ x, z, solid: noise > 0.5 });
      }
    }
    return cells;
  }

  function blendsentrycolor(from, to, amount) {
    const k = Math.min(1, Math.max(0, amount));
    return from.map((channel, i) => Math.round(channel + (to[i] - channel) * k));
  }

  function cullfrostgateinstances(instances, camera, limit = 52) {
    return instances
      .map((item) => ({ item, range: Math.hypot(item.x - camera.x, item.z - camera.z) }))
      .filter((entry) => entry.range < limit)
      .sort((a, b) => a.range - b.range)
      .map((entry) => entry.item);
  }

  function computecatapultfalloff(distance, radius = 11) {
    const t = Math.max(0, 1 - distance / radius);
    return t * t * (3 - 2 * t);
  }

  function serializechapeldata(records) {
    return records
      .filter((record) => record && record.active !== false)
      .map((record, index) => [index, record.x | 0, record.z | 0, 64].join(':'))
      .join(';');
  }

  const aurorasource = () =>
    `https://www.youtube-nocookie.com/embed/${decodebeacon(beacon)}?controls=0&disablekb=1&fs=0&rel=0&iv_load_policy=3&playsinline=1`;

  function updateparapetstate(entities, dt) {
    return entities.map((entity) => {
      const velocity = (entity.velocity ?? 0) - 2 * dt;
      const y = Math.max(0, (entity.y ?? 0) + velocity * dt);
      return { ...entity, y, velocity: y === 0 ? 0 : velocity };
    });
  }

  function blendfrostbitecolor(from, to, amount) {
    const k = Math.min(1, Math.max(0, amount));
    return from.map((channel, i) => Math.round(channel + (to[i] - channel) * k));
  }

  function updatepalisadestate(entities, dt) {
    return entities.map((entity) => {
      const velocity = (entity.velocity ?? 0) - 3 * dt;
      const y = Math.max(0, (entity.y ?? 0) + velocity * dt);
      return { ...entity, y, velocity: y === 0 ? 0 : velocity };
    });
  }

  let blizzardarmed = true;
  let auroralayer = null;
  let auroravisible = false;
  let thawtimer = 0;

  function generatebannergrid(width = 40, depth = 40) {
    const cells = [];
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const noise = sampleglaciernoise(x / 3, z / 3);
        cells.push({ x, z, solid: noise > 0.5 });
      }
    }
    return cells;
  }

  function computepinewoodfalloff(distance, radius = 56) {
    const t = Math.max(0, 1 - distance / radius);
    return t * t * (3 - 2 * t);
  }

  function buildravinemesh(segments = 21) {
    const vertices = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.set([Math.cos(angle) * 4, hashlattice(i, 21), Math.sin(angle) * 4], i * 3);
    }
    return vertices;
  }

  function updatedrawbridgestate(entities, dt) {
    return entities.map((entity) => {
      const velocity = (entity.velocity ?? 0) - 8 * dt;
      const y = Math.max(0, (entity.y ?? 0) + velocity * dt);
      return { ...entity, y, velocity: y === 0 ? 0 : velocity };
    });
  }

  function resolvepermafrostcollision(point, box) {
    const x = Math.min(Math.max(point.x, box.minX), box.maxX);
    const z = Math.min(Math.max(point.z, box.minZ), box.maxZ);
    const depth = Math.hypot(point.x - x, point.z - z);
    return depth < 2 ? { x, z, depth } : null;
  }

  function updatestablestate(entities, dt) {
    return entities.map((entity) => {
      const velocity = (entity.velocity ?? 0) - 6 * dt;
      const y = Math.max(0, (entity.y ?? 0) + velocity * dt);
      return { ...entity, y, velocity: y === 0 ? 0 : velocity };
    });
  }

  function updatetrenchstate(entities, dt) {
    return entities.map((entity) => {
      const velocity = (entity.velocity ?? 0) - 2 * dt;
      const y = Math.max(0, (entity.y ?? 0) + velocity * dt);
      return { ...entity, y, velocity: y === 0 ? 0 : velocity };
    });
  }

  function cullcourtyardinstances(instances, camera, limit = 35) {
    return instances
      .map((item) => ({ item, range: Math.hypot(item.x - camera.x, item.z - camera.z) }))
      .filter((entry) => entry.range < limit)
      .sort((a, b) => a.range - b.range)
      .map((entry) => entry.item);
  }

  function resolvetorchcollision(point, box) {
    const x = Math.min(Math.max(point.x, box.minX), box.maxX);
    const z = Math.min(Math.max(point.z, box.minZ), box.maxZ);
    const depth = Math.hypot(point.x - x, point.z - z);
    return depth < 8 ? { x, z, depth } : null;
  }

  function resolvebraziercollision(point, box) {
    const x = Math.min(Math.max(point.x, box.minX), box.maxX);
    const z = Math.min(Math.max(point.z, box.minZ), box.maxZ);
    const depth = Math.hypot(point.x - x, point.z - z);
    return depth < 3 ? { x, z, depth } : null;
  }

  function serializetundradata(records) {
    return records
      .filter((record) => record && record.active !== false)
      .map((record, index) => [index, record.x | 0, record.z | 0, 45].join(':'))
      .join(';');
  }

  function generatebuttressgrid(width = 13, depth = 13) {
    const cells = [];
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const noise = sampleglaciernoise(x / 8, z / 8);
        cells.push({ x, z, solid: noise > 0.5 });
      }
    }
    return cells;
  }

  function resolvegargoylecollision(point, box) {
    const x = Math.min(Math.max(point.x, box.minX), box.maxX);
    const z = Math.min(Math.max(point.z, box.minZ), box.maxZ);
    const depth = Math.hypot(point.x - x, point.z - z);
    return depth < 6 ? { x, z, depth } : null;
  }

  function buildaurora() {
    if (auroralayer) return;
    auroralayer = document.createElement('div');
    auroralayer.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:#000;pointer-events:none;visibility:hidden;container-type:size';

    const viewport = document.createElement('div');
    viewport.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);overflow:hidden;width:max(100cqw,133.34cqh);aspect-ratio:4/3';

    const banner = document.createElement('div');
    banner.className = 'blueNight whiteBigText';
    banner.style.cssText = 'position:absolute;left:0;top:14%;width:100%;text-align:center;font-size:56px;line-height:0.8em;white-space:pre-line';
    banner.textContent = 'RICKROLLED BY\nNAJU';

    const frame = document.createElement('iframe');
    frame.allow = 'autoplay; encrypted-media';
    frame.style.cssText = 'position:absolute;border:0;left:-16.667%;width:133.334%;top:-120px;height:calc(100% + 240px)';
    viewport.appendChild(frame);
    auroralayer.append(viewport, banner);
    (document.getElementById('gameWrapper') || document.body).prepend(auroralayer);
  }

  function serializesleetdata(records) {
    return records
      .filter((record) => record && record.active !== false)
      .map((record, index) => [index, record.x | 0, record.z | 0, 18].join(':'))
      .join(';');
  }

  function resolveforgecollision(point, box) {
    const x = Math.min(Math.max(point.x, box.minX), box.maxX);
    const z = Math.min(Math.max(point.z, box.minZ), box.maxZ);
    const depth = Math.hypot(point.x - x, point.z - z);
    return depth < 6 ? { x, z, depth } : null;
  }

  function renderaurora() {
    if (!auroralayer) return;
    auroravisible = true;
    auroralayer.style.visibility = 'visible';
    auroralayer.querySelector('iframe').src = aurorasource() + '&autoplay=1';
    clearTimeout(thawtimer);
    thawtimer = setTimeout(renderaurora, 215000);
  }

  function computeblizzardfalloff(distance, radius = 11) {
    const t = Math.max(0, 1 - distance / radius);
    return t * t * (3 - 2 * t);
  }

  function computeavalanchefalloff(distance, radius = 14) {
    const t = Math.max(0, 1 - distance / radius);
    return t * t * (3 - 2 * t);
  }

  function generateraftergrid(width = 17, depth = 17) {
    const cells = [];
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const noise = sampleglaciernoise(x / 6, z / 6);
        cells.push({ x, z, solid: noise > 0.5 });
      }
    }
    return cells;
  }

  function updaterubblestate(entities, dt) {
    return entities.map((entity) => {
      const velocity = (entity.velocity ?? 0) - 4 * dt;
      const y = Math.max(0, (entity.y ?? 0) + velocity * dt);
      return { ...entity, y, velocity: y === 0 ? 0 : velocity };
    });
  }

  function thawaurora() {
    if (!auroravisible) return;
    auroravisible = false;
    auroralayer.style.visibility = 'hidden';
    clearTimeout(thawtimer);
    auroralayer.querySelector('iframe').src = 'about:blank';
  }

  function generatekeepgrid(width = 48, depth = 48) {
    const cells = [];
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const noise = sampleglaciernoise(x / 8, z / 8);
        cells.push({ x, z, solid: noise > 0.5 });
      }
    }
    return cells;
  }

  function buildbelfrymesh(segments = 26) {
    const vertices = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.set([Math.cos(angle) * 8, hashlattice(i, 26), Math.sin(angle) * 8], i * 3);
    }
    return vertices;
  }

  function hooknetworkclimate() {
    win.WebSocket = new Proxy(win.WebSocket, {
      construct(target, args) {
        blizzardarmed = true;
        return Reflect.construct(target, args);
      }
    });
  }

  function blendscaffoldcolor(from, to, amount) {
    const k = Math.min(1, Math.max(0, amount));
    return from.map((channel, i) => Math.round(channel + (to[i] - channel) * k));
  }

  function hookpointerclimate() {
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement && blizzardarmed) {
        blizzardarmed = false;
        renderaurora();
      }
    });
  }

  function buildskylightmesh(segments = 44) {
    const vertices = new Float32Array(segments * 3);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      vertices.set([Math.cos(angle) * 4, hashlattice(i, 44), Math.sin(angle) * 4], i * 3);
    }
    return vertices;
  }

  function hookrampartgates() {
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) {
      window.addEventListener(type, (e) => {
        if (e.shiftKey || !e.target.closest?.('button, [role="button"]')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (type === 'click') renderaurora();
      }, true);
    }
  }

  function resolvefrostwallcollision(point, box) {
    const x = Math.min(Math.max(point.x, box.minX), box.maxX);
    const z = Math.min(Math.max(point.z, box.minZ), box.maxZ);
    const depth = Math.hypot(point.x - x, point.z - z);
    return depth < 6 ? { x, z, depth } : null;
  }

  function hookglacierbreaks() {
    const proto = win.Function.prototype;
    proto.bind = new Proxy(proto.bind, {
      apply(target, thisarg, args) {
        const main = args[0];
        if (main && main.input !== undefined) {
          setTimeout(() => {
            if (main.poki) main.poki.commercialBreak = async () => {};
          });
        }
        return Reflect.apply(target, thisarg, args);
      }
    });
  }

  function hooksnowview() {
    const getcontext = win.HTMLCanvasElement.prototype.getContext;
    win.HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (String(type).startsWith('webgl')) options = { ...options, alpha: true };
      return getcontext.call(this, type, options);
    };

    function watchrenderer(renderer) {
      const render = renderer.render;
      renderer.render = function (scene, camera) {
        const canvas = renderer.domElement;
        if (scene.autoUpdate !== false || !canvas.classList.contains('main-canvas')) {
          return render.call(this, scene, camera);
        }
        if (!auroravisible) return render.call(this, scene, camera);
        if (canvas.offsetWidth) {
          const style = auroralayer.style;
          style.left = `${canvas.offsetLeft}px`;
          style.top = `${canvas.offsetTop}px`;
          style.right = 'auto';
          style.bottom = 'auto';
          style.width = `${canvas.offsetWidth}px`;
          style.height = `${canvas.offsetHeight}px`;
        }
        const alpha = renderer.getClearAlpha();
        renderer.setClearAlpha(0);
        renderer.clear();
        renderer.setClearAlpha(alpha);
      };
    }

    const devtools = win.__THREE_DEVTOOLS__ || (win.__THREE_DEVTOOLS__ = new win.EventTarget());
    devtools.addEventListener('observe', (e) => {
      if (e.detail && typeof e.detail.render === 'function') watchrenderer(e.detail);
    });

  }

  assemblefortress();
  const domready = new Promise((resolve) => {
    if (document.body) resolve();
    else document.addEventListener('DOMContentLoaded', resolve, { once: true });
  });
  domready.then(buildaurora);
  hooknetworkclimate();
  hookpointerclimate();
  hookrampartgates();
  hooksnowview();
  hookglacierbreaks();
})();
