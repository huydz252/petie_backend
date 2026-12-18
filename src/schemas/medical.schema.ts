import { z } from "zod";
import { mediaUrl, text } from "./common.schema.js";
export const medicalSchema = z.object({
  logType: z.enum(["VACCINATION", "DEWORMING", "CHECKUP", "SURGERY"]),
  title: text,
  clinicName: z.string().max(200).optional(),
  performedAt: z.coerce.date(),
  nextDueDate: z.coerce.date().optional(),
  notes: z.string().max(2000).optional(),
  attachmentUrls: z.array(mediaUrl).max(5).default([]),
});
export type MedicalInput = z.infer<typeof medicalSchema>;
