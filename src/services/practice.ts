export type PracticeRole = "owner" | "contact" | "unrelated";
export type DeliveryStatus = "queued" | "provider_accepted" | "failed";
type Sample = {
  id: string;
  at: number;
  latitude: number;
  longitude: number;
  accuracy: number;
  synced: boolean;
};
type Clip = { id: string; at: number; synced: boolean; muted: boolean };
export type PracticeIncident = {
  id: string;
  startedAt: number;
  endedAt: number | null;
  synced: boolean;
  syncedEnd: boolean;
  seenAt: number | null;
  interrupted: boolean;
  locations: Sample[];
  clips: Clip[];
  delivery: DeliveryStatus;
  endDelivery: DeliveryStatus | null;
  keep: boolean;
};

export type PracticeState = {
  online: boolean;
  invitation: "accepted" | "pending" | "revoked";
  incident: PracticeIncident | null;
  permissions: { location: boolean; camera: boolean; microphone: boolean };
  storageFull: boolean;
  uploadFailure: boolean;
  clockOffset: number;
};

export const initialPracticeState: PracticeState = {
  online: true,
  invitation: "accepted",
  incident: null,
  permissions: { location: true, camera: true, microphone: true },
  storageFull: false,
  uploadFailure: false,
  clockOffset: 0,
};

type Action =
  | { type: "start"; id: string; at: number }
  | { type: "end" | "acknowledge"; at: number }
  | { type: "setConnection"; online: boolean }
  | { type: "capture" | "expire"; at: number }
  | { type: "permission"; permission: keyof PracticeState["permissions"] }
  | { type: "delivery"; event: "start" | "end"; status: DeliveryStatus }
  | {
      type:
        | "sync"
        | "invite"
        | "accept"
        | "revoke"
        | "interrupt"
        | "resume"
        | "storage"
        | "uploadFailure"
        | "keep"
        | "delete"
        | "advanceClock";
    };

const retentionMs = 30 * 24 * 60 * 60 * 1000;
function appendSample(
  state: PracticeState,
  incident: PracticeIncident,
  at: number,
): PracticeIncident {
  const n = incident.locations.length;
  return {
    ...incident,
    locations: state.permissions.location
      ? [
          ...incident.locations,
          {
            id: incident.id + "-location-" + n,
            at,
            latitude: 28.6139 + n * 0.0004,
            longitude: 77.209 + n * 0.0003,
            accuracy: 20,
            synced: state.online && incident.synced,
          },
        ]
      : incident.locations,
    clips:
      state.permissions.camera && !state.storageFull
        ? [
            ...incident.clips,
            {
              id: incident.id + "-clip-" + incident.clips.length,
              at,
              muted: !state.permissions.microphone,
              synced: state.online && incident.synced && !state.uploadFailure,
            },
          ]
        : incident.clips,
  };
}
export function practiceNeedsSync(incident: PracticeIncident) {
  return (
    !incident.synced ||
    (incident.endedAt !== null && !incident.syncedEnd) ||
    incident.locations.some((sample) => !sample.synced) ||
    incident.clips.some((clip) => !clip.synced)
  );
}
export function restorePracticeState(saved: PracticeState): PracticeState {
  const state = { ...initialPracticeState, ...saved };
  if (!state.incident) return state;
  const incident = {
    ...state.incident,
    interrupted: state.incident.interrupted ?? false,
    locations: state.incident.locations ?? [],
    clips: state.incident.clips ?? [],
    delivery: state.incident.delivery ?? "queued",
    endDelivery: state.incident.endDelivery ?? null,
    keep: state.incident.keep ?? false,
  };
  const restored = saved.incident?.locations
    ? incident
    : appendSample(
        { ...initialPracticeState, online: incident.synced },
        incident,
        incident.startedAt,
      );
  return {
    ...state,
    incident: { ...restored, interrupted: restored.endedAt === null },
  };
}
export function practiceSummary(state: PracticeState, role: PracticeRole) {
  const incident = visiblePracticeIncident(state, role);
  if (!incident) return null;
  return JSON.stringify({ practice: true, incident }, null, 2);
}
export function practiceIncidentLink(
  state: PracticeState,
  role: PracticeRole,
  url: string,
) {
  const incident = visiblePracticeIncident(state, role);
  return incident && url === "beacon://incident/" + incident.id
    ? incident
    : null;
}

export function practiceTransition(
  state: PracticeState,
  role: PracticeRole,
  action: Action,
): PracticeState {
  const { incident } = state;
  switch (action.type) {
    case "start":
      if (
        role !== "owner" ||
        (incident && (incident.endedAt === null || practiceNeedsSync(incident)))
      )
        return state;
      return {
        ...state,
        incident: appendSample(
          state,
          {
            id: action.id,
            startedAt: action.at,
            endedAt: null,
            synced: state.online,
            syncedEnd: false,
            seenAt: null,
            interrupted: false,
            locations: [],
            clips: [],
            delivery: "queued",
            endDelivery: null,
            keep: false,
          },
          action.at,
        ),
      };
    case "end":
      if (role !== "owner" || !incident || incident.endedAt !== null)
        return state;
      return {
        ...state,
        incident: {
          ...incident,
          endedAt: action.at,
          syncedEnd: incident.synced && state.online,
          interrupted: false,
          endDelivery: "queued",
        },
      };
    case "setConnection":
      return role === "owner" ? { ...state, online: action.online } : state;
    case "sync":
      if (role !== "owner" || !state.online || !incident) return state;
      return {
        ...state,
        incident: {
          ...incident,
          synced: true,
          syncedEnd: incident.endedAt !== null,
          locations: incident.locations.map((sample) => ({
            ...sample,
            synced: true,
          })),
          clips: state.uploadFailure
            ? incident.clips
            : incident.clips.map((clip) => ({ ...clip, synced: true })),
        },
      };
    case "invite":
      return role === "owner" && state.invitation === "revoked"
        ? { ...state, invitation: "pending" }
        : state;
    case "accept":
      return role === "contact" && state.invitation === "pending"
        ? { ...state, invitation: "accepted" }
        : state;
    case "revoke":
      return role === "owner" ? { ...state, invitation: "revoked" } : state;
    case "acknowledge":
      if (
        role !== "contact" ||
        !state.online ||
        !incident?.synced ||
        state.invitation !== "accepted" ||
        incident.seenAt !== null
      )
        return state;
      return { ...state, incident: { ...incident, seenAt: action.at } };
    case "capture":
      return role === "owner" &&
        incident &&
        incident.endedAt === null &&
        !incident.interrupted
        ? { ...state, incident: appendSample(state, incident, action.at) }
        : state;
    case "interrupt":
    case "resume":
      return role === "owner" && incident && incident.endedAt === null
        ? {
            ...state,
            incident: { ...incident, interrupted: action.type === "interrupt" },
          }
        : state;
    case "permission":
      return role === "owner"
        ? {
            ...state,
            permissions: {
              ...state.permissions,
              [action.permission]: !state.permissions[action.permission],
            },
          }
        : state;
    case "storage":
      return role === "owner"
        ? { ...state, storageFull: !state.storageFull }
        : state;
    case "uploadFailure":
      return role === "owner"
        ? { ...state, uploadFailure: !state.uploadFailure }
        : state;
    case "advanceClock":
      return role === "owner"
        ? { ...state, clockOffset: state.clockOffset + 300000 }
        : state;
    case "delivery":
      if (
        role !== "owner" ||
        !incident ||
        !state.online ||
        !incident.synced ||
        state.invitation !== "accepted" ||
        (action.event === "end" && !incident.syncedEnd)
      )
        return state;
      return {
        ...state,
        incident: {
          ...incident,
          [action.event === "start" ? "delivery" : "endDelivery"]:
            action.status,
        },
      };
    case "keep":
      return role === "owner" && incident
        ? { ...state, incident: { ...incident, keep: !incident.keep } }
        : state;
    case "delete":
      return role === "owner" &&
        incident &&
        incident.endedAt !== null &&
        !practiceNeedsSync(incident)
        ? { ...state, incident: null }
        : state;
    case "expire":
      return role === "owner" &&
        incident &&
        incident.endedAt !== null &&
        !practiceNeedsSync(incident) &&
        !incident.keep &&
        action.at >= incident.startedAt + retentionMs
        ? { ...state, incident: null }
        : state;
  }
}

export function visiblePracticeIncident(
  state: PracticeState,
  role: PracticeRole,
) {
  if (role === "owner") return state.incident;
  if (
    role !== "contact" ||
    state.invitation !== "accepted" ||
    !state.incident?.synced
  )
    return null;
  return {
    ...state.incident,
    endedAt: state.incident.syncedEnd ? state.incident.endedAt : null,
    interrupted: false,
    locations: state.incident.locations.filter((sample) => sample.synced),
    clips: state.incident.clips.filter((clip) => clip.synced),
    endDelivery: state.incident.syncedEnd ? state.incident.endDelivery : null,
  };
}
