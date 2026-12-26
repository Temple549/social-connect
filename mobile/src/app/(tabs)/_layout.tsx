import { router, Tabs } from 'expo-router';
import { StyleSheet, View, type ColorValue } from 'react-native';
import { Icon, type IconName } from '@/components/ui';
import { radius, useTheme } from '@/lib/theme';

function tabIcon(name: IconName, activeName: IconName) {
  // The colour is always one of the tint strings set below.
  return function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Icon name={focused ? activeName : name} size={24} color={color as string} />;
  };
}

function CreateIcon() {
  const t = useTheme();
  return (
    <View style={[styles.create, { backgroundColor: t.primary }]}>
      <Icon name="add" size={26} color={t.onPrimary} />
    </View>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // The bar keeps its height, so larger names would be cut off. Screen readers say them.
        tabBarAllowFontScaling: false,
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.muted,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.border },
        sceneStyle: { backgroundColor: t.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home-outline', 'home') }} />
      <Tabs.Screen name="content" options={{ title: 'Content', tabBarIcon: tabIcon('grid-outline', 'grid') }} />
      <Tabs.Screen
        name="create"
        options={{
          title: 'Create post',
          tabBarAccessibilityLabel: 'Create post',
          tabBarLabel: () => null,
          tabBarIcon: CreateIcon,
          tabBarIconStyle: { flex: 1, width: 52 },
        }}
        listeners={{
          tabPress: (event) => {
            event.preventDefault();
            router.push('/compose');
          },
        }}
      />
      <Tabs.Screen name="inbox" options={{ title: 'Inbox', tabBarIcon: tabIcon('chatbubble-outline', 'chatbubble') }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights', tabBarIcon: tabIcon('stats-chart-outline', 'stats-chart') }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  create: {
    width: 48,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
