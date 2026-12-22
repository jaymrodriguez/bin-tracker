// Xcode 27 only builds targets for iOS 15 or later. Some pods (and their resource
// bundles) still declare iOS 9-13, which fails the build. This raises every pod
// target to at least MIN_IOS when `expo prebuild` writes the Podfile.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const MIN_IOS = '15.1';
const MARKER = '# [bintrack] minimum pod deployment target';

const SNIPPET = `
    ${MARKER}
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |build_config|
        if build_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < ${MIN_IOS}
          build_config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${MIN_IOS}'
        end
      end
    end
`;

module.exports = function withPodsDeploymentTarget(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfile, 'utf8');
      if (!contents.includes(MARKER)) {
        const hook = /post_install do \|installer\|\n/;
        if (!hook.test(contents)) {
          throw new Error('withPodsDeploymentTarget: no post_install block found in Podfile');
        }
        contents = contents.replace(hook, (match) => match + SNIPPET);
        fs.writeFileSync(podfile, contents);
      }
      return cfg;
    },
  ]);
};
