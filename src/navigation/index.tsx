import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text } from 'react-native';
import { useAuth } from '../lib/AuthContext';
import LoginScreen from '../screens/LoginScreen';
import SignUpScreen from '../screens/SignUpScreen';
import HomeScreen from '../screens/HomeScreen';
import BinDetailScreen from '../screens/BinDetailScreen';
import CreateEditBinScreen from '../screens/CreateEditBinScreen';
import ScannerScreen from '../screens/ScannerScreen';
import SearchScreen from '../screens/SearchScreen';
import LocationsScreen from '../screens/LocationsScreen';

export type RootStackParamList = {
  Auth: undefined;
  Main: undefined;
  BinDetail: { binId: string };
  CreateBin: { locationId?: string };
  EditBin: { binId: string };
};

export type AuthStackParamList = {
  Login: undefined;
  SignUp: undefined;
};

export type TabParamList = {
  Home: undefined;
  Search: undefined;
  Scanner: undefined;
  Locations: undefined;
};

const RootStack = createNativeStackNavigator<RootStackParamList>();
const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

function AuthNavigator() {
  return (
    <AuthStack.Navigator screenOptions={{ headerShown: false }}>
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="SignUp" component={SignUpScreen} />
    </AuthStack.Navigator>
  );
}

function TabIcon({ name, focused }: { name: string; focused: boolean }) {
  const icons: Record<string, string> = {
    Home: '📦',
    Search: '🔍',
    Scanner: '📷',
    Locations: '📍',
  };
  return <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.5 }}>{icons[name]}</Text>;
}

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused }) => <TabIcon name={route.name} focused={focused} />,
        tabBarActiveTintColor: '#2563EB',
        tabBarInactiveTintColor: '#6B7280',
        headerStyle: { backgroundColor: '#2563EB' },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '700' },
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} options={{ title: 'Bins' }} />
      <Tab.Screen name="Search" component={SearchScreen} />
      <Tab.Screen name="Scanner" component={ScannerScreen} />
      <Tab.Screen name="Locations" component={LocationsScreen} />
    </Tab.Navigator>
  );
}

export default function Navigation() {
  const { session, loading } = useAuth();

  if (loading) return null;

  return (
    <NavigationContainer>
      <RootStack.Navigator screenOptions={{ headerShown: false }}>
        {session ? (
          <>
            <RootStack.Screen name="Main" component={MainTabs} />
            <RootStack.Screen
              name="BinDetail"
              component={BinDetailScreen}
              options={{ headerShown: true, title: 'Bin Details', headerStyle: { backgroundColor: '#2563EB' }, headerTintColor: '#fff' }}
            />
            <RootStack.Screen
              name="CreateBin"
              component={CreateEditBinScreen}
              options={{ headerShown: true, title: 'New Bin', headerStyle: { backgroundColor: '#2563EB' }, headerTintColor: '#fff' }}
            />
            <RootStack.Screen
              name="EditBin"
              component={CreateEditBinScreen}
              options={{ headerShown: true, title: 'Edit Bin', headerStyle: { backgroundColor: '#2563EB' }, headerTintColor: '#fff' }}
            />
          </>
        ) : (
          <RootStack.Screen name="Auth" component={AuthNavigator} />
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
}
