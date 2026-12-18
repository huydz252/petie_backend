import { fuzz } from "./geolocation.js";
import { createHmac } from "node:crypto";
// Stable offsets prevent an observer averaging repeated requests to recover a home address.
export function publicAlert(a: {
  id: string;
  lostLatitude: number;
  lostLongitude: number;
  contactPhone: string;
  [key: string]: unknown;
}) {
  const { contactPhone: _phone, ...safe } = a;
  const p = fuzz(
    a.lostLatitude,
    a.lostLongitude,
    createHmac("sha256", process.env.JWT_SECRET!).update(a.id).digest(),
  );
  return { ...safe, lostLatitude: p.latitude, lostLongitude: p.longitude };
}
