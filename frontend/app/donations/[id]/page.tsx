import { DonationDetailView } from "@/components/donations/donation-detail-view";

export default async function DonationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DonationDetailView donationId={Number(id)} />;
}
