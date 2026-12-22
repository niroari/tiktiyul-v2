/** Links that open part of a trip to whoever holds them, in the order shown to the user. */
export const TRIP_LINK_LABELS = {
  teacher:      "כלי למחנכים",
  "class-edit": "עדכון פרטי תלמידים",
  "room-fill":  "שיבוץ חדרים",
  "bus-check":  "בדיקת אוטובוסים",
  invite:       "הזמנת שותפים לטיול",
} as const;

export type TripLinkKind = keyof typeof TRIP_LINK_LABELS;
export type TripLinkCounts = Record<TripLinkKind, number>;

export const TRIP_LINK_KINDS = Object.keys(TRIP_LINK_LABELS) as TripLinkKind[];
