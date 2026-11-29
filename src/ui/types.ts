export type AsyncAction = void | Promise<void>;

export type FamilySession = {
  name: string;
  groupName: string;
  inviteCode: string;
  serverUrl: string;
};

export type FamilyMember = {
  id: string;
  name: string;
  status?: {
    batteryPercent: number | null;
    latitude: number | null;
    longitude: number | null;
    accuracy?: number | null;
    updatedAt: string | number | null;
    sharingEnabled: boolean;
  } | null;
  isSelf?: boolean;
};

export type FeedItem = {
  id: string | number;
  kind: "message" | "event";
  type?: string | null;
  text: string;
  createdAt: string | number;
  actorId?: string | null;
  actorName: string;
  source?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  placeLabel?: string | null;
  isSelf?: boolean;
};

export type CurrentDevice = {
  batteryPercent: number | null;
  latitude: number | null;
  longitude: number | null;
  updatedAt: string | number | null;
  photoUri?: string | null;
};

export type LocationPermission =
  | "unknown"
  | "not_requested"
  | "denied"
  | "foreground"
  | "background";

export type TrackingStatus = {
  enabled: boolean;
  permission: LocationPermission;
  appActive: boolean;
  busy?: boolean;
  error?: string | null;
};

export type OnboardingProps = {
  defaultServerUrl?: string;
  busy?: boolean;
  error?: string | null;
  onCreateFamily: (input: {
    name: string;
    groupName: string;
    serverUrl: string;
  }) => AsyncAction;
  onJoinFamily: (input: {
    name: string;
    inviteCode: string;
    serverUrl: string;
  }) => AsyncAction;
};

export type DashboardProps = {
  session: FamilySession;
  members: FamilyMember[];
  feed: FeedItem[];
  device: CurrentDevice;
  tracking: TrackingStatus;
  locationHabit: string;
  savingLocationHabit?: boolean;
  locationHabitError?: string | null;
  selfiePromptPending?: boolean;
  sendingChat?: boolean;
  onSendChat: (message: string) => AsyncAction;
  onSaveLocationHabit: (text: string) => AsyncAction;
  onManualPickupCue: () => AsyncAction;
  onEnableTracking: () => AsyncAction;
  onPauseTracking: () => AsyncAction;
  onTakeSelfie: () => AsyncAction;
  onSignOut: () => AsyncAction;
  onRefresh: () => AsyncAction;
};

export type SelfiePromptReason = "pickup" | "app_open" | "manual";

export type SelfiePromptProps = {
  visible: boolean;
  reason: SelfiePromptReason;
  photoUri?: string | null;
  busy?: boolean;
  error?: string | null;
  onTakeSelfie: () => AsyncAction;
  onDismiss: () => AsyncAction;
};
