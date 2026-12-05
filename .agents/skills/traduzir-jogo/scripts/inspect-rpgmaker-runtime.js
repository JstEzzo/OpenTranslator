'use strict';

const fs = require('node:fs');
const path = require('node:path');

function inspect(game, scene) {
  const dir = fs.existsSync(path.join(game, 'js/plugins.js')) ? game : path.join(game, 'www');
  const source = fs.readFileSync(path.join(dir, 'js/plugins.js'), 'utf8');
  const manifest = source.match(/\bvar\s+\$plugins\s*=\s*(\[[\s\S]*\])\s*;?\s*$/);
  if (!manifest) throw new Error('Expected the RPG Maker generated JSON plugin manifest.');
  const plugins = JSON.parse(manifest[1]).filter(plugin => plugin.status === true);
  const candidates = plugins.flatMap(plugin => Object.entries(plugin.parameters || {})
    .filter(([, value]) => typeof value === 'string' && value.includes(scene))
    .map(([parameter, value]) => {
      let sceneId;
      let panorama;
      let controls;
      try {
        const config = JSON.parse(value);
        sceneId = config?.Id;
        if (sceneId === scene && typeof config.Panorama === 'string') panorama = JSON.parse(config.Panorama)?.Image;
        if (sceneId === scene && typeof config.WindowList === 'string') {
          controls = JSON.parse(config.WindowList).flatMap(raw => {
            const win = JSON.parse(raw);
            if (!win.CommandList) return [];
            return JSON.parse(win.CommandList).map((item, index) => {
              const command = JSON.parse(item);
              const decision = JSON.parse(command.DecisionEvent || '{}');
              const target = /^SceneManager\.push\((Scene_Options|Scene_Load)\);?$/.exec(decision.Script || '');
              return { window: win.Id, index, label: command.Text || null,
                action: target?.[1] || (decision.Script === 'SceneManager.exit();' ? 'EXIT' :
                  Number(decision.CommandId) ? 'COMMON_EVENT' : 'UNKNOWN') };
            });
          });
        }
      } catch {}
      return { plugin: plugin.name, parameter, exactSceneId: sceneId === scene,
        ...(typeof panorama === 'string' && panorama ? { panorama } : {}),
        ...(controls ? { controls } : {}) };
    }));
  return { scene, plugins: plugins.map(plugin => plugin.name), candidates, manifest: 'js/plugins.js' };
}

if (require.main === module) {
  try {
    if (process.argv.length !== 4 || !process.argv[3]) throw new Error('Usage: inspect-rpgmaker-runtime.js GAME SCENE');
    console.log(JSON.stringify(inspect(process.argv[2], process.argv[3]), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { inspect };
