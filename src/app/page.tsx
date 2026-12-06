import { MetaDashboard } from "@/components/MetaDashboard";
import { getUnits } from "@lib/data";

export default function HomePage() {
  const units = getUnits();
  return <MetaDashboard units={units} />;
}
