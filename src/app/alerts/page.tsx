import { AlertsFeed } from "@/components/AlertsFeed";
import { getAlerts, getProcessedVideos } from "@lib/data";

export default function AlertsPage() {
  const alerts = getAlerts();
  const videos = getProcessedVideos();
  return <AlertsFeed alerts={alerts} videos={videos} />;
}
