import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import ts from 'typescript';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const require = createRequire(import.meta.url);
const source = readFileSync(process.env.APP_STARTUP_TEST_SOURCE || new URL('./App.tsx', import.meta.url), 'utf8');
const compiledApp = ts.transpileModule(source, {
  fileName: 'App.tsx',
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;

const savedSession = {
  token: 'test-session',
  serverUrl: 'http://localhost:8787',
  group: { id: 'family-1', name: 'Test family', inviteCode: 'TEST123' },
  member: {
    id: 'member-1',
    name: 'Test member',
    status: { sharingEnabled: false, batteryPercent: null },
  },
};

const never = () => new Promise(() => {});

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

// Exercise the real startup effects without loading native Expo modules or the
// Dashboard's presentational components. Network/native responses stay controllable.
async function mountApp(t, options = {}) {
  const calls = { getMe: 0, foregroundPermission: 0 };
  const api = {
    DEFAULT_SERVER_URL: 'https://example.com',
    getSession: async () => options.session === undefined ? savedSession : options.session,
    getSharingEnabledLocally: async () => false,
    getMe: async () => ({ group: savedSession.group, member: savedSession.member }),
    getMembers: async () => ({ members: [savedSession.member] }),
    getFeed: async () => ({ items: [], nextCursor: 0 }),
    saveSession: async () => {},
    clearSession: async () => {},
    setSharingEnabledLocally: async () => {},
    updateStatus: async () => {},
    revokeSession: async () => {},
    ...options.api,
  };
  const getMe = api.getMe;
  api.getMe = (...args) => { calls.getMe += 1; return getMe(...args); };

  const location = {
    Accuracy: { Balanced: 3 },
    getForegroundPermissionsAsync: async () => ({ granted: false }),
    getBackgroundPermissionsAsync: async () => ({ granted: false }),
    hasStartedLocationUpdatesAsync: async () => false,
    startLocationUpdatesAsync: async () => {},
    stopLocationUpdatesAsync: async () => {},
    watchPositionAsync: async () => ({ remove() {} }),
    ...options.location,
  };
  const getForegroundPermission = location.getForegroundPermissionsAsync;
  location.getForegroundPermissionsAsync = (...args) => {
    calls.foregroundPermission += 1;
    return getForegroundPermission(...args);
  };
  const modules = {
    react: React,
    'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': {
      ActivityIndicator: 'ActivityIndicator',
      View: 'View',
      StyleSheet: { create: (styles) => styles },
      Platform: { OS: 'ios' },
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    },
    'expo-battery': { getBatteryLevelAsync: async () => 0.8, ...options.battery },
    'expo-image-picker': {},
    'expo-location': location,
    'expo-notifications': { setNotificationHandler() {}, getPermissionsAsync: async () => ({ granted: false }) },
    'expo-sensors': {
      Accelerometer: { isAvailableAsync: async () => false, setUpdateInterval() {}, addListener: () => ({ remove() {} }) },
    },
    'expo-task-manager': { isAvailableAsync: async () => false, ...options.taskManager },
    'expo-status-bar': { StatusBar: 'StatusBar' },
    './src/api': api,
    './src/foregroundLocation': { watchForegroundLocation: location.watchPositionAsync },
    './src/locationTask': {
      batteryPercent: (level) => level < 0 ? null : Math.round(level * 100),
      LOCATION_TASK_NAME: 'test-location-task',
      handleLocation: async () => {},
      resetLocationState: async () => {},
    },
    './src/habits': {
      DEFAULT_LOCATION_HABIT: 'Take one mindful breath',
      getLocationHabit: async () => 'Take one mindful breath',
      saveLocationHabit: async (habit) => habit,
      ...options.habits,
    },
    './src/logic/pickup': {},
    './src/ui': { Dashboard: 'Dashboard', Onboarding: 'Onboarding', SelfiePrompt: 'SelfiePrompt' },
  };
  const appModule = { exports: {} };
  vm.runInNewContext(compiledApp, {
    module: appModule,
    exports: appModule.exports,
    require: (name) => {
      assert.ok(Object.hasOwn(modules, name), `Unexpected App dependency: ${name}`);
      return modules[name];
    },
    process: { env: {} },
    console,
    Error,
    // Polling is outside startup; tests drive only the startup promises.
    setInterval: () => Symbol('interval'),
    clearInterval() {},
  }, { filename: 'App.tsx' });

  let renderer;
  await act(async () => { renderer = TestRenderer.create(React.createElement(appModule.exports.default)); });
  t.after(async () => { await act(async () => renderer.unmount()); });
  return { renderer, calls };
}

test('saved family screen renders while server session validation never responds', async (t) => {
  const { renderer, calls } = await mountApp(t, { api: { getMe: never } });
  assert.equal(calls.getMe, 1, 'server validation should run in the background');
  assert.equal(renderer.root.findByType('Dashboard').props.session.groupName, 'Test family');
  assert.equal(renderer.root.findAllByType('ActivityIndicator').length, 0);
});

test('onboarding renders while battery and habit reads never respond', async (t) => {
  const { renderer } = await mountApp(t, {
    session: null,
    battery: { getBatteryLevelAsync: never },
    habits: { getLocationHabit: never },
  });
  assert.equal(renderer.root.findByType('Onboarding').props.busy, false);
  assert.equal(renderer.root.findAllByType('ActivityIndicator').length, 0);
});

test('saved family screen renders while native permission restoration never responds', async (t) => {
  const { renderer, calls } = await mountApp(t, {
    location: { getForegroundPermissionsAsync: never },
  });
  assert.equal(calls.foregroundPermission, 1);
  assert.equal(renderer.root.findByType('Dashboard').props.session.name, 'Test member');
});

test('unreachable family server leaves saved family visible and reports the error', async (t) => {
  const offline = async () => { throw new Error('Family server is offline'); };
  const { renderer } = await mountApp(t, {
    api: { getMe: offline, getMembers: offline, getFeed: offline },
  });
  const dashboard = renderer.root.findByType('Dashboard');
  assert.equal(dashboard.props.session.groupName, 'Test family');
  assert.match(dashboard.props.tracking.error, /Family server is offline/);
});

test('late server session validation cannot restore a family after sign out', async (t) => {
  const validation = deferred();
  const { renderer } = await mountApp(t, { api: { getMe: () => validation.promise } });
  await act(async () => { await renderer.root.findByType('Dashboard').props.onSignOut(); });
  assert.equal(renderer.root.findAllByType('Dashboard').length, 0);
  assert.equal(renderer.root.findAllByType('Onboarding').length, 1);

  await act(async () => {
    validation.resolve({ group: savedSession.group, member: savedSession.member });
  });
  assert.equal(renderer.root.findAllByType('Dashboard').length, 0);
  assert.equal(renderer.root.findAllByType('Onboarding').length, 1);
});

test('late automatic pickup response cannot add a cue or open a selfie prompt after pause', async (t) => {
  const pickup = deferred();
  const sharingMember = { ...savedSession.member, status: { ...savedSession.member.status, sharingEnabled: true } };
  const pickupSources = [];
  const { renderer } = await mountApp(t, {
    session: { ...savedSession, member: sharingMember },
    api: {
      getSharingEnabledLocally: async () => true,
      getMe: async () => ({ group: savedSession.group, member: sharingMember }),
      postPickup: (_session, source) => {
        pickupSources.push(source);
        return pickup.promise;
      },
    },
  });
  assert.deepEqual(pickupSources, ['app_open']);
  await act(async () => { await renderer.root.findByType('Dashboard').props.onPauseTracking(); });
  assert.equal(renderer.root.findByType('Dashboard').props.tracking.enabled, false);

  await act(async () => {
    pickup.resolve({ item: { id: 1, actorId: sharingMember.id, kind: 'event', type: 'pickup', text: 'Picked up phone' } });
  });
  assert.equal(renderer.root.findByType('Dashboard').props.feed.length, 0);
  assert.equal(renderer.root.findByType('Dashboard').props.selfiePromptPending, false);
  assert.equal(renderer.root.findByType('SelfiePrompt').props.visible, false);
});

test('background task finishing startup after pause is stopped even when pause saw no running task', async (t) => {
  const backgroundStart = deferred();
  const sharingMember = { ...savedSession.member, status: { ...savedSession.member.status, sharingEnabled: true } };
  let startCalls = 0;
  let stopCalls = 0;
  let startedChecks = 0;
  const { renderer } = await mountApp(t, {
    session: { ...savedSession, member: sharingMember },
    api: {
      getSharingEnabledLocally: async () => true,
      getMe: async () => ({ group: savedSession.group, member: sharingMember }),
    },
    location: {
      getForegroundPermissionsAsync: async () => ({ granted: true }),
      getBackgroundPermissionsAsync: async () => ({ granted: true }),
      hasStartedLocationUpdatesAsync: async () => { startedChecks += 1; return false; },
      startLocationUpdatesAsync: () => { startCalls += 1; return backgroundStart.promise; },
      stopLocationUpdatesAsync: async () => { stopCalls += 1; },
    },
    taskManager: { isAvailableAsync: async () => true },
  });
  assert.equal(startCalls, 1);
  await act(async () => { await renderer.root.findByType('Dashboard').props.onPauseTracking(); });
  assert.equal(startedChecks, 2, 'startup and pause both see the task as not running');
  assert.equal(stopCalls, 0);
  assert.equal(renderer.root.findByType('Dashboard').props.tracking.enabled, false);

  await act(async () => { backgroundStart.resolve(); });
  assert.equal(stopCalls, 1, 'the task must stop as soon as its pending start finishes');
  assert.equal(renderer.root.findByType('Dashboard').props.tracking.enabled, false);
});
