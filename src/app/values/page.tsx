import { ValuesRadar } from "@/components/ValuesRadar";
import { getValuesHistory } from "@lib/data";

export default function ValuesPage() {
  const history = getValuesHistory();
  return <ValuesRadar entries={history} />;
}
