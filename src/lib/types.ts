import { Timestamp } from "firebase/firestore";

// ─── Trip ───────────────────────────────────────────────────────────────────

export type TripClass = {
  name: string;       // e.g. "ט׳1"
  studentCount: number;
};

export type Trip = {
  id: string;
  name: string;
  schoolName: string;
  startDate: string;  // ISO date string "YYYY-MM-DD"
  endDate: string;
  classes: TripClass[];
  accommodation: string;
  transport: string;
  ownerUid: string;
  collaborators: string[];  // uids
  inviteToken?: string;
  createdAt: string;
  updatedAt: string;
};

// ─── Student ─────────────────────────────────────────────────────────────────

export type Gender = "male" | "female";

export type Student = {
  id: string;
  firstName: string;
  lastName: string;
  class: string;
  gender: Gender;
  phone?: string;
  idNumber?: string;
  isGoing: boolean;
  dietaryFlags: {
    vegetarian: boolean;
    vegan: boolean;
    glutenFree: boolean;
  };
  medicalNotes?: string;
  notes?: string;
  participationDays?: number[]; // undefined = all days; [1] = day 1 only; [2] = day 2 only; etc.
};

// ─── Staff ───────────────────────────────────────────────────────────────────

export type StaffMember = {
  id: string;
  name: string;
  role: string;
  phone: string;
  gender?: Gender;
};

// ─── Walking groups (who walks with which class) ─────────────────────────────

export type WalkingGroup = {
  staffIds: string[];
  parentIds: string[];
  guideIds: string[];
};

// Guides from the guiding company. Kept apart from staff, so they don't get rooms.
export type WalkingGuide = { name: string; phone: string };

// ─── Parent ───────────────────────────────────────────────────────────────────

export type Parent = {
  id: string;
  name: string;
  phone: string;
  gender?: Gender;
  childName: string;   // student they are accompanying
  childClass: string;  // that student's class
};

// ─── Class links (teacher links that propose changes) ────────────────────────

export type ClassLinkKind = "class-edit" | "room-fill";
export type ClassLink = { token: string; class: string };

// ─── Pending update (teacher-proposed student change OR room assignment) ────────

export type PendingUpdate = {
  id: string;
  tripId: string;
  token: string;
  type?: "student" | "room-assignment"; // undefined = "student" (backward compat)
  studentClass: string;                 // used for grouping in both types
  // student-specific (type === "student" or undefined)
  studentId?: string;
  studentFirstName?: string;
  studentLastName?: string;
  proposedIsGoing?: boolean;
  proposedDietaryFlags?: { vegetarian: boolean; vegan: boolean; glutenFree: boolean };
  proposedMedicalNotes?: string;
  proposedNotes?: string;
  // room-assignment-specific
  // Only what the teacher changed: students moved into each room, and edited notes.
  proposedRooms?: Array<{ roomId: string; studentIds: string[]; notes?: string }>;
  proposedUnassignedIds?: string[];     // students taken out of their room
  submittedAt: Timestamp;
  status: "pending" | "approved" | "rejected";
};

// ─── Appendix status ─────────────────────────────────────────────────────────

export type AppendixStatus = "empty" | "in_progress" | "done";

export type TripProgress = {
  [key: string]: AppendixStatus;
};

// ─── Appendix Dalet (Itinerary / Schedules) ─────────────────────────────────

export type ItineraryRow = {
  id: string;
  day: string;
  time: string;
  activity: string;
  notes: string;
};

export type TripSchedule = {
  id: string;
  name: string;
  description?: string;
  rows: ItineraryRow[];
  createdAt?: string;
};

export type DaletData = {
  activeScheduleId: string;
  schedules: TripSchedule[];
  rows: ItineraryRow[]; // Synchronized with active schedule for backward compatibility
};

// ─── Certificates & Vouchers (תעודות וואוצ׳רים) ──────────────────────────────

export type CertificateGroup = {
  id: string;
  name: string;
  isDefault?: boolean;
};

export type CertificateItem = {
  id: string;
  title: string;        // Editable document title
  notes?: string;       // Optional note / voucher # / validity / person name
  groupId: string;      // ID of the CertificateGroup
  fileUrl: string;      // Firebase Storage download URL
  fileName: string;     // Original file name
  fileType: string;     // MIME type or extension
  fileSize: number;     // Size in bytes
  uploadedAt: string;   // ISO timestamp
};

export type CertificatesData = {
  groups: CertificateGroup[];
  items: CertificateItem[];
};
