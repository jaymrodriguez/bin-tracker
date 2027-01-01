import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { LinkingOptions, NavigatorScreenParams } from '@react-navigation/native';
import { createNativeStackNavigator, NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SyncStatusBar } from '../components/SyncStatusBar';
import { colors } from '../components/ui';
import { useAuth } from '../lib/auth';
import { useHousehold } from '../lib/household';
import BinDetailScreen from '../screens/BinDetailScreen';
import BinEditScreen from '../screens/BinEditScreen';
import BinsScreen from '../screens/BinsScreen';
import CategoriesScreen from '../screens/CategoriesScreen';
import HouseholdScreen from '../screens/HouseholdScreen';
import ItemEditScreen from '../screens/ItemEditScreen';
import LocationsScreen from '../screens/LocationsScreen';
import LoginScreen from '../screens/LoginScreen';
import PrintLabelsScreen from '../screens/PrintLabelsScreen';
import SearchScreen from '../screens/SearchScreen';

export type TabParamList = {
  Bins: undefined;
  Search: undefined;
  Locations: undefined;
  Household: undefined;
};

export type RootStackParamList = {
  Login: undefined;
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  BinDetail: { binId: string };
  BinEdit: { binId?: string };
  ItemEdit: { binId: string; itemId?: string };
  Categories: undefined;
  PrintLabels: { binIds?: string[] } | undefined;
};

// bintrack://bin/<id> is what each bin's QR label contains. Scanning it with the
// iPhone Camera app opens that bin, with the Bins tab underneath for Back.
export const linking: LinkingOptions<RootStackParamList> = {
  prefixes: ['bintrack://'],
  config: {
    initialRouteName: 'Tabs',
    screens: {
      Tabs: { screens: { Bins: 'bins', Search: 'search', Locations: 'locations', Household: 'household' } },
      BinDetail: 'bin/:binId',
    },
  },
};

export type RootScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

const TAB_ICONS: Record<keyof TabParamList, string> = {
  Bins: '📦',
  Search: '🔍',
  Locations: '🏠',
  Household: '👪',
};

function Tabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: colors.primary,
        tabBarIcon: ({ focused }) => (
          <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{TAB_ICONS[route.name]}</Text>
        ),
      })}
    >
      <Tab.Screen name="Bins" component={BinsScreen} />
      <Tab.Screen name="Search" component={SearchScreen} />
      <Tab.Screen name="Locations" component={LocationsScreen} />
      <Tab.Screen name="Household" component={HouseholdScreen} />
    </Tab.Navigator>
  );
}

// Shown right after first sign-in, until the household arrives from the server.
function WaitingForHousehold() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <SyncStatusBar />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <ActivityIndicator />
        <Text style={{ marginTop: 12, color: colors.muted, textAlign: 'center' }}>
          Setting up your household. This needs an internet connection the first time.
        </Text>
      </View>
    </View>
  );
}

export function RootNavigator() {
  const { session, loading } = useAuth();
  const { householdId } = useHousehold();

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!session) {
    return (
      <Stack.Navigator>
        <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
      </Stack.Navigator>
    );
  }

  if (!householdId) return <WaitingForHousehold />;

  return (
    <Stack.Navigator screenOptions={{ headerBackTitle: 'Back' }}>
      <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
      <Stack.Screen name="BinDetail" component={BinDetailScreen} options={{ headerShown: false }} />
      <Stack.Screen name="BinEdit" component={BinEditScreen} options={{ headerShown: false, presentation: 'modal' }} />
      <Stack.Screen name="ItemEdit" component={ItemEditScreen} options={{ headerShown: false, presentation: 'modal' }} />
      <Stack.Screen name="Categories" component={CategoriesScreen} options={{ headerShown: false }} />
      <Stack.Screen name="PrintLabels" component={PrintLabelsScreen} options={{ headerShown: false, presentation: 'modal' }} />
    </Stack.Navigator>
  );
}
