import { PowerSyncContext } from '@powersync/react';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/lib/auth';
import { linking, RootNavigator } from './src/navigation';
import { powersync } from './src/powersync/db';

export default function App() {
  return (
    <PowerSyncContext.Provider value={powersync}>
      <AuthProvider>
        <SafeAreaProvider>
          <NavigationContainer linking={linking}>
            <RootNavigator />
          </NavigationContainer>
          <StatusBar style="dark" />
        </SafeAreaProvider>
      </AuthProvider>
    </PowerSyncContext.Provider>
  );
}
