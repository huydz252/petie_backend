import { sosRepository } from "../repositories/sos.repository.js";
import { requireOwnedPet } from "./pet.service.js";
import { publicAlert } from "../shared/public-alert.js";
import { notifyNearby } from "./notification.service.js";
import { distanceKm } from "../shared/geolocation.js";
import { HttpError } from "../shared/http-error.js";
import type { SosInput, NearbyInput, ResolveStatus, SightingInput } from "../schemas/sos.schema.js";
import type { RealtimeEvents } from "../realtime/events.js";
export function createSosService(events: RealtimeEvents) {
  return {
    async reportSighting(sosId: string, userId: string, data: SightingInput) {
      const sighting = await sosRepository.sightingCreate(sosId, userId, data);
      events.broadcast("sos_broadcast", { id: sosId });
      return sighting;
    },
    async sightings(sosId: string, userId: string) {
      if (!(await sosRepository.owned(sosId, userId)))
        throw new HttpError(404, "Không tìm thấy báo cáo SOS của bạn");
      return sosRepository.sightings(sosId);
    },
    async detail(sosId: string, userId: string) {
      const alert = await sosRepository.ownedDetail(sosId, userId);
      if (!alert) throw new HttpError(404, "Không tìm thấy báo cáo SOS của bạn");
      return alert;
    },
    async create(userId: string, data: SosInput) {
      await requireOwnedPet(data.petId, userId);
      const alert = await sosRepository.create(userId, data);
      const safe = publicAlert(alert);
      events.broadcast("sos_broadcast", safe);
      void notifyNearby(
        userId,
        data.lostLatitude,
        data.lostLongitude,
        alert.pet.name,
        alert.id,
      ).catch((error) => console.error("FCM delivery failed", error));
      return safe;
    },
    async nearby(userId: string, query: NearbyInput) {
      const alerts = await sosRepository.nearby(query, userId);
      return alerts
        .filter((a) =>
          a.authorId === userId
            ? true
            : distanceKm(query.lat, query.lng, a.lostLatitude, a.lostLongitude) <= query.radius,
        )
        .map(publicAlert);
    },
    async resolve(id: string, userId: string, status: ResolveStatus) {
      const alert = await sosRepository.owned(id, userId);
      if (!alert) throw new HttpError(404, "Không tìm thấy báo cáo của bạn");
      await sosRepository.resolve(alert.id, alert.petId, status);
      events.broadcast("sos_broadcast", { id: alert.id, status });
      return { ok: true };
    },
  };
}
