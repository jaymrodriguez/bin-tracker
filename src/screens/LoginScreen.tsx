import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { Button, colors } from '../components/ui';
import { useAuth } from '../lib/auth';

export default function LoginScreen() {
  const { signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);

  const onSignIn = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (e) {
      Alert.alert('Sign-in failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 32 }}>
      <Text style={{ fontSize: 48, textAlign: 'center' }}>📦</Text>
      <Text style={{ fontSize: 32, fontWeight: '800', textAlign: 'center', color: colors.text, marginTop: 8 }}>
        BinTrack
      </Text>
      <Text style={{ fontSize: 16, textAlign: 'center', color: colors.muted, marginTop: 8, marginBottom: 40 }}>
        Find anything in your storage bins in under 30 seconds.
      </Text>
      {busy ? <ActivityIndicator /> : <Button title="Sign in with Google" onPress={onSignIn} />}
      <Text style={{ fontSize: 13, textAlign: 'center', color: colors.muted, marginTop: 24 }}>
        Family members: sign in with the Google account your invite was sent to.
      </Text>
    </View>
  );
}
