import { redirect } from "next/navigation";

export default async function DonationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/charity/donations/${id}`);
}
