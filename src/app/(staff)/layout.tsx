import { Shell } from "@/app/_components/shell/shell";
import { requireStaff } from "@/modules/auth";
import { UploadQueueProvider } from "./upload/upload-queue";

// Display only: the guard here reads the user for the top bar. Every staff page still calls requireStaff() first.
// The upload queue lives here, so leaving Upload does not stop the files being sent (AD-11).
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireStaff();
  return (
    <Shell actor={actor}>
      <UploadQueueProvider>{children}</UploadQueueProvider>
    </Shell>
  );
}
