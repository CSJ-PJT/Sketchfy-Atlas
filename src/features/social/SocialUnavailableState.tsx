import { Users } from "lucide-react"; import { useI18n } from "../../lib/i18n"; import { atlas21Copy } from "../atlas21/copy";
export function SocialUnavailableState() { const { language } = useI18n(); return <section className="atlas-panel social-unavailable"><h2><Users /> {atlas21Copy(language, "friends")}</h2><p>{atlas21Copy(language, "socialPreparing")}</p></section>; }
