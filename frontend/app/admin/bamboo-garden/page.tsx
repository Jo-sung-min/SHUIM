import { redirect } from "next/navigation";

export default function PreviousGardenPage() {
  redirect("/bamboo?communityId=public");
}
