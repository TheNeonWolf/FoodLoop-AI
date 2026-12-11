import { DonationDetailView } from "@/components/donations/donation-detail-view";

export default async function CharityDonationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DonationDetailView donationId={Number(id)} />;
}
