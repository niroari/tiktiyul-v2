import type { Student } from "@/lib/types";

/** Response of GET /api/class-edit/[token]: only what the edit form shows. No ID number or phone. */
export type ClassEditData = {
  tripId: string;
  class: string;
  tripName: string;
  schoolName: string;
  students: Required<Pick<Student,
    "id" | "firstName" | "lastName" | "class" | "isGoing" | "dietaryFlags" | "medicalNotes" | "notes"
  >>[];
};
