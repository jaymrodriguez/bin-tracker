// Extends app.json with settings that come from .env.
// Google Sign-In on iOS needs the reversed iOS client ID as a URL scheme.
module.exports = ({ config }) => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';
  const iosUrlScheme = iosClientId
    ? `com.googleusercontent.apps.${iosClientId.replace('.apps.googleusercontent.com', '')}`
    : undefined;

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      './plugins/withPodsDeploymentTarget',
      iosUrlScheme
        ? ['@react-native-google-signin/google-signin', { iosUrlScheme }]
        : '@react-native-google-signin/google-signin',
    ],
  };
};
