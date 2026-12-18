import { userRepository } from "../repositories/user.repository.js";
import { distanceKm } from "../shared/geolocation.js";
import { getMessaging } from "firebase-admin/messaging";
export async function notifyNearby(
  authorId: string,
  latitude: number,
  longitude: number,
  petName: string,
  sosId: string,
): Promise<void> {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) return;
  const users = await userRepository.notificationRecipients(authorId);
  const tokens = users
    .filter((u) => distanceKm(latitude, longitude, u.latitude!, u.longitude!) <= 5)
    .map((u) => u.fcmToken!);
  for (let i = 0; i < tokens.length; i += 500) {
    await getMessaging().sendEachForMulticast({
      tokens: tokens.slice(i, i + 500),
      notification: {
        title: "Một bạn nhỏ cần giúp đỡ",
        body: `${petName} đang thất lạc trong khu vực của bạn`,
      },
      data: { sosId },
    });
  }
}
