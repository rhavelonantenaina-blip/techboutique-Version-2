import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  ShieldCheck,
  Star,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import type { Product, ProductReview, PublicClientAccount } from '../../../shared/types.ts';
import { apiRequest, apiUrl } from '../lib/api.ts';

interface ProductReviewsSectionProps {
  product: Product;
  reviews: ProductReview[];
  loading?: boolean;
  clientAccount: PublicClientAccount | null;
  hasPurchased: boolean;
  alreadyReviewed: boolean;
  onReviewSubmitted: (review: ProductReview) => void;
  onReviewUpdated?: (review: ProductReview) => void;
  onReviewDeleted?: (reviewId: string) => void;
  onHelpfulUpdated: (reviewId: string, helpfulCount: number, hasVotedHelpful: boolean) => void;
  onOpenAccount: () => void;
}

interface LightboxPhoto {
  src: string;
  authorName: string;
  rating: number;
  title: string;
  verifiedPurchase: boolean;
  createdAt: string;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Décevant',
  2: 'Moyen',
  3: 'Correct',
  4: 'Très bien',
  5: 'Excellent',
};

const MAX_PHOTOS = 4;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SAFE_PHOTO_PATH_RE = /^\/api\/v1\/public\/review-photos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

function resolveReviewPhotoSrc(url: string): string | null {
  const trimmed = url.trim();
  if (!SAFE_PHOTO_PATH_RE.test(trimmed)) return null;
  return apiUrl(trimmed.slice('/api/v1'.length));
}

async function compressImageToDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Impossible de lire ce fichier.'));
    reader.readAsDataURL(file);
  });

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return dataUrl;
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Image invalide ou corrompue.'));
    el.src = dataUrl;
  });

  const maxEdge = 1000;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxEdge || height > maxEdge) {
    const scale = maxEdge / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, width, height);

  const webp = canvas.toDataURL('image/webp', 0.82);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/jpeg', 0.82);
}

export const StarRatingRow: React.FC<{
  value: number;
  sizeClass?: string;
}> = ({ value, sizeClass = 'h-4 w-4' }) => (
  <span className="inline-flex items-center gap-0.5" aria-label={`Note ${value.toFixed(1)} sur 5`}>
    {[1, 2, 3, 4, 5].map((star) => {
      const filled = value >= star - 0.25;
      const half = !filled && value >= star - 0.75;
      return (
        <span key={star} className="relative inline-flex">
          <Star className={`${sizeClass} text-slate-200`} />
          {(filled || half) && (
            <span
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{ width: filled ? '100%' : '50%' }}
            >
              <Star className={`${sizeClass} fill-[#FACC15] text-[#FACC15]`} />
            </span>
          )}
        </span>
      );
    })}
  </span>
);

export const ProductReviewsSection: React.FC<ProductReviewsSectionProps> = ({
  product,
  reviews,
  loading = false,
  clientAccount,
  hasPurchased,
  alreadyReviewed,
  onReviewSubmitted,
  onReviewUpdated,
  onReviewDeleted,
  onHelpfulUpdated,
  onOpenAccount,
}) => {
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [withPhotosOnly, setWithPhotosOnly] = useState(false);
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<'recent' | 'helpful' | 'highest' | 'lowest'>('recent');
  const [votingReviewId, setVotingReviewId] = useState<string | null>(null);
  const [voteNotice, setVoteNotice] = useState<string | null>(null);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editRating, setEditRating] = useState<number>(5);
  const [editHoverRating, setEditHoverRating] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editComment, setEditComment] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [lightboxPhotos, setLightboxPhotos] = useState<LightboxPhoto[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stats = useMemo(() => {
    const count = reviews.length;
    const avg =
      count > 0
        ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / count).toFixed(1))
        : 0;
    const verifiedCount = reviews.filter((r) => r.verifiedPurchase).length;
    const photoReviewsCount = reviews.filter((r) => (r.photos?.length ?? 0) > 0).length;

    const distribution = [5, 4, 3, 2, 1].map((stars) => {
      const n = reviews.filter((r) => r.rating === stars).length;
      const pct = count > 0 ? Math.round((n / count) * 100) : 0;
      return { stars, count: n, pct };
    });

    return { count, avg, verifiedCount, photoReviewsCount, distribution };
  }, [reviews]);

  const galleryPhotos = useMemo<LightboxPhoto[]>(() => {
    const items: LightboxPhoto[] = [];
    for (const rev of reviews) {
      for (const rawUrl of rev.photos ?? []) {
        const src = resolveReviewPhotoSrc(rawUrl);
        if (src) {
          items.push({
            src,
            authorName: rev.authorName,
            rating: rev.rating,
            title: rev.title,
            verifiedPurchase: rev.verifiedPurchase,
            createdAt: rev.createdAt,
          });
        }
      }
    }
    return items;
  }, [reviews]);

  const displayedReviews = useMemo(() => {
    const filtered = reviews.filter((r) => {
      if (verifiedOnly && !r.verifiedPurchase) return false;
      if (withPhotosOnly && (!r.photos || r.photos.length === 0)) return false;
      if (starFilter !== null && r.rating !== starFilter) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'helpful') {
        const diff = (b.helpfulCount ?? 0) - (a.helpfulCount ?? 0);
        if (diff !== 0) return diff;
      } else if (sortBy === 'highest') {
        if (b.rating !== a.rating) return b.rating - a.rating;
      } else if (sortBy === 'lowest') {
        if (a.rating !== b.rating) return a.rating - b.rating;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [reviews, verifiedOnly, withPhotosOnly, starFilter, sortBy]);

  useEffect(() => {
    if (lightboxPhotos.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxPhotos([]);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((i) => (i + 1) % lightboxPhotos.length);
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((i) => (i - 1 + lightboxPhotos.length) % lightboxPhotos.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxPhotos.length]);

  const openLightbox = (items: LightboxPhoto[], startIdx: number) => {
    setLightboxPhotos(items);
    setLightboxIndex(startIdx);
  };

  async function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;
    setPhotoError(null);

    const remaining = MAX_PHOTOS - photos.length;
    if (remaining <= 0) {
      setPhotoError(`Vous avez déjà ajouté le maximum de ${MAX_PHOTOS} photos.`);
      return;
    }

    const toProcess = fileList.slice(0, remaining);
    if (fileList.length > remaining) {
      setPhotoError(`Seules les ${remaining} première${remaining > 1 ? 's' : ''} photo${remaining > 1 ? 's' : ''} ont été retenues (max ${MAX_PHOTOS}).`);
    }

    for (const file of toProcess) {
      if (!ACCEPTED_TYPES.has(file.type)) {
        setPhotoError('Format non pris en charge. Utilisez JPG, PNG ou WebP.');
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        setPhotoError('Chaque photo doit faire moins de 10 Mo avant optimisation.');
        continue;
      }
      setUploadingPhotos((n) => n + 1);
      try {
        const compressedDataUrl = await compressImageToDataUrl(file);
        const estimatedBytes = Math.round((compressedDataUrl.length * 3) / 4);
        if (estimatedBytes > MAX_UPLOAD_BYTES) {
          setPhotoError('Photo encore trop volumineuse après compression (max 4 Mo).');
          continue;
        }
        const res = await apiRequest<{ url: string }>('/client/reviews/upload', {
          method: 'POST',
          body: JSON.stringify({ dataBase64: compressedDataUrl }),
        });
        setPhotos((prev) => (prev.length < MAX_PHOTOS && !prev.includes(res.url) ? [...prev, res.url] : prev));
      } catch (err) {
        setPhotoError(err instanceof Error ? err.message : "Échec de l'envoi de la photo.");
      } finally {
        setUploadingPhotos((n) => Math.max(0, n - 1));
      }
    }
  }

  function removePhoto(urlToRemove: string) {
    setPhotos((prev) => prev.filter((u) => u !== urlToRemove));
    setPhotoError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (uploadingPhotos > 0) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ review: ProductReview }>(`/client/products/${product.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({
          rating,
          title,
          comment,
          photos,
        }),
      });
      onReviewSubmitted(res.review);
      setTitle('');
      setComment('');
      setPhotos([]);
      setPhotoError(null);
      setRating(5);
      setFeedback({ type: 'success', text: 'Merci ! Votre avis « Achat vérifié » a bien été publié.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Impossible de publier votre avis.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleHelpful(rev: ProductReview) {
    setVoteNotice(null);
    if (!clientAccount) {
      setVoteNotice('Connectez-vous pour indiquer qu’un avis vous a été utile.');
      return;
    }
    setVotingReviewId(rev.id);
    try {
      const res = await apiRequest<{ reviewId: string; helpfulCount: number; hasVotedHelpful: boolean }>(
        `/client/products/${product.id}/reviews/${rev.id}/helpful`,
        { method: 'POST' },
      );
      onHelpfulUpdated(res.reviewId, res.helpfulCount, res.hasVotedHelpful);
    } catch {
      setVoteNotice('Impossible d’enregistrer votre vote pour le moment.');
    } finally {
      setVotingReviewId(null);
    }
  }

  function startEditReview(rev: ProductReview) {
    setEditingReviewId(rev.id);
    setEditRating(rev.rating);
    setEditHoverRating(null);
    setEditTitle(rev.title);
    setEditComment(rev.comment);
    setEditError(null);
    setConfirmDeleteId(null);
  }

  async function handleSaveEdit(e: React.FormEvent, rev: ProductReview) {
    e.preventDefault();
    setEditError(null);
    setEditSaving(true);
    try {
      const res = await apiRequest<{ review: ProductReview }>(
        `/client/products/${product.id}/reviews/${rev.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            rating: editRating,
            title: editTitle,
            comment: editComment,
            photos: rev.photos ?? [],
          }),
        },
      );
      onReviewUpdated?.(res.review);
      setEditingReviewId(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Impossible de modifier cet avis.');
    } finally {
      setEditSaving(false);
    }
  }

  async function handleDeleteReview(revId: string) {
    setDeletingId(revId);
    setVoteNotice(null);
    try {
      await apiRequest(`/client/products/${product.id}/reviews/${revId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      if (editingReviewId === revId) setEditingReviewId(null);
      onReviewDeleted?.(revId);
    } catch (err) {
      setVoteNotice(err instanceof Error ? err.message : 'Impossible de supprimer cet avis.');
    } finally {
      setDeletingId(null);
    }
  }

  const activeStarValue = hoverRating ?? rating;
  const hasActiveFilters = verifiedOnly || withPhotosOnly || starFilter !== null;
  const currentLightbox = lightboxPhotos[lightboxIndex];

  return (
    <section
      id="avis-clients"
      aria-labelledby="product-reviews-heading"
      className="rounded-3xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8"
    >
      {/* Header & filters */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] pb-5">
        <div>
          <h2 id="product-reviews-heading" className="flex items-center gap-2 font-display text-xl font-bold text-[#0A2540]">
            <Star className="h-5 w-5 fill-[#FACC15] text-[#FACC15]" />
            Notes &amp; avis clients vérifiés
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Retours authentifiés et photos partagées par les acheteurs de {product.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setVerifiedOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              verifiedOnly
                ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#15803D]'
                : 'border-[#E2E8F0] bg-white text-slate-600 hover:bg-[#F8FAFC]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Vérifiés
          </button>
          <button
            type="button"
            onClick={() => setWithPhotosOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              withPhotosOnly
                ? 'border-[#93C5FD] bg-[#EFF6FF] text-[#1D4ED8]'
                : 'border-[#E2E8F0] bg-white text-slate-600 hover:bg-[#F8FAFC]'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            Avec photos
            {stats.photoReviewsCount > 0 && (
              <span className="tabular-nums text-[11px] opacity-80">({stats.photoReviewsCount})</span>
            )}
          </button>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'helpful' | 'highest' | 'lowest')}
            aria-label="Trier les avis"
            className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0A2540] outline-none focus:border-[#2563EB]"
          >
            <option value="recent">Plus récents</option>
            <option value="helpful">Plus utiles</option>
            <option value="highest">Meilleures notes</option>
            <option value="lowest">Notes les plus basses</option>
          </select>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Summary + Photo Gallery + Reviews List */}
        <div className="space-y-5 lg:col-span-7">
          {/* Rating summary & interactive star distribution */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] p-5 sm:grid-cols-12">
            <div className="flex flex-col justify-center sm:col-span-4 sm:border-r sm:border-[#E2E8F0] sm:pr-4">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-4xl font-extrabold tabular-nums text-[#0A2540]">
                  {stats.avg > 0 ? stats.avg.toFixed(1) : '—'}
                </span>
                <span className="text-xs font-semibold text-slate-400">/ 5</span>
              </div>
              <div className="mt-2">
                <StarRatingRow value={stats.avg} sizeClass="h-4 w-4" />
              </div>
              <p className="mt-2 text-xs font-medium text-slate-600 tabular-nums">
                {stats.count} avis publié{stats.count > 1 ? 's' : ''}
              </p>
              {stats.verifiedCount > 0 && (
                <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#16A34A]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  {stats.verifiedCount} achat{stats.verifiedCount > 1 ? 's' : ''} vérifié{stats.verifiedCount > 1 ? 's' : ''}
                </p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-8 sm:pl-2">
              {stats.distribution.map((row) => {
                const isSelected = starFilter === row.stars;
                return (
                  <button
                    key={row.stars}
                    type="button"
                    onClick={() => setStarFilter(isSelected ? null : row.stars)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1 text-left text-xs transition-colors ${
                      isSelected ? 'bg-[#FEF3C7]/70 ring-1 ring-[#F59E0B]/40' : 'hover:bg-white'
                    }`}
                  >
                    <span className="w-9 shrink-0 font-semibold tabular-nums text-[#0A2540]">
                      {row.stars} ★
                    </span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#E2E8F0]">
                      <div
                        className="h-full rounded-full bg-[#FACC15] transition-all duration-300"
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                    <span className="w-10 shrink-0 text-right tabular-nums text-slate-500">
                      {row.pct}%
                    </span>
                    <span className="w-6 shrink-0 text-right text-[11px] tabular-nums text-slate-400">
                      {row.count}
                    </span>
                  </button>
                );
              })}
              {hasActiveFilters && (
                <div className="pt-1 text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setStarFilter(null);
                      setVerifiedOnly(false);
                      setWithPhotosOnly(false);
                    }}
                    className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                  >
                    Réinitialiser les filtres
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Aggregated Customer Photos Strip */}
          {galleryPhotos.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0A2540]">
                <ImageIcon className="h-3.5 w-3.5 text-[#2563EB]" />
                Photos des clients ({galleryPhotos.length})
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {galleryPhotos.slice(0, 10).map((item, idx) => (
                  <button
                    key={`${item.src}-${idx}`}
                    type="button"
                    onClick={() => openLightbox(galleryPhotos, idx)}
                    className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] transition-all hover:border-[#2563EB]"
                    aria-label={`Voir la photo de ${item.authorName}`}
                  >
                    <img
                      src={item.src}
                      alt={`Photo client — ${item.title}`}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      loading="lazy"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {voteNotice && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-2 text-xs text-[#1E3A8A]">
              <span>{voteNotice}</span>
              {!clientAccount && (
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="font-bold text-[#2563EB] underline"
                >
                  Se connecter
                </button>
              )}
            </div>
          )}

          {/* Review Cards */}
          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] p-8 text-xs font-medium text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
              Chargement des avis clients...
            </div>
          ) : displayedReviews.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#FAFBFD] p-6 text-center">
              <p className="text-sm font-semibold text-[#0A2540]">
                {hasActiveFilters
                  ? 'Aucun avis ne correspond à vos filtres.'
                  : 'Aucun avis détaillé pour le moment.'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {hasActiveFilters
                  ? 'Essayez de retirer un filtre pour voir tous les retours clients.'
                  : 'Soyez le premier acheteur à partager votre retour et vos photos.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayedReviews.map((rev) => {
                const validPhotos = (rev.photos ?? [])
                  .map((u) => resolveReviewPhotoSrc(u))
                  .filter((u): u is string => u !== null);
                const revLightboxItems: LightboxPhoto[] = validPhotos.map((src) => ({
                  src,
                  authorName: rev.authorName,
                  rating: rev.rating,
                  title: rev.title,
                  verifiedPurchase: rev.verifiedPurchase,
                  createdAt: rev.createdAt,
                }));

                const isEditing = editingReviewId === rev.id;
                const editActiveStar = editHoverRating ?? editRating;
                return (
                  <article
                    key={rev.id}
                    className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:p-5 transition-colors hover:border-[#BFDBFE]"
                  >
                    {isEditing ? (
                      <form onSubmit={(e) => void handleSaveEdit(e, rev)} className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0A2540]">
                            Modifier votre avis ({editActiveStar}/5 — {RATING_LABELS[editActiveStar]})
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingReviewId(null)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                            aria-label="Annuler la modification"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1" role="radiogroup" aria-label="Modifier la note">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              role="radio"
                              aria-checked={editRating === star}
                              onMouseEnter={() => setEditHoverRating(star)}
                              onMouseLeave={() => setEditHoverRating(null)}
                              onClick={() => setEditRating(star)}
                              className="rounded-lg p-0.5 transition-transform hover:scale-110"
                            >
                              <Star
                                className={`h-6 w-6 ${
                                  star <= editActiveStar ? 'fill-[#FACC15] text-[#FACC15]' : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          required
                          maxLength={120}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0A2540] outline-none focus:border-[#2563EB]"
                        />
                        <textarea
                          rows={3}
                          required
                          maxLength={1500}
                          value={editComment}
                          onChange={(e) => setEditComment(e.target.value)}
                          className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0A2540] outline-none focus:border-[#2563EB]"
                        />
                        {editError && (
                          <p className="rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-[#DC2626]">
                            {editError}
                          </p>
                        )}
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingReviewId(null)}
                            className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Annuler
                          </button>
                          <button
                            type="submit"
                            disabled={editSaving}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {editSaving ? 'Enregistrement...' : 'Enregistrer'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <StarRatingRow value={rev.rating} sizeClass="h-3.5 w-3.5" />
                              <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                                {rev.rating}/5
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-[#0A2540]">{rev.title}</h3>
                          </div>
                          {rev.verifiedPurchase && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[#DCFCE7] px-2.5 py-1 text-[11px] font-bold text-[#15803D]">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Achat vérifié
                            </span>
                          )}
                        </div>

                        <p className="mt-2.5 whitespace-pre-line text-xs leading-relaxed text-slate-600">
                          {rev.comment}
                        </p>

                        {validPhotos.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {validPhotos.map((src, idx) => (
                              <button
                                key={`${rev.id}-photo-${idx}`}
                                type="button"
                                onClick={() => openLightbox(revLightboxItems, idx)}
                                className="group relative h-20 w-20 overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] transition-all hover:border-[#2563EB] sm:h-24 sm:w-24"
                                aria-label={`Agrandir la photo ${idx + 1} de l'avis de ${rev.authorName}`}
                              >
                                <img
                                  src={src}
                                  alt={`Photo ${idx + 1} — ${rev.title}`}
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                  loading="lazy"
                                />
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                          <p className="text-[11px] text-slate-500">
                            Par <strong className="text-[#0A2540]">{rev.authorName}</strong> ·{' '}
                            {new Date(rev.createdAt).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                            {rev.updatedAt && <span className="ml-1 text-slate-400">(modifié)</span>}
                          </p>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {rev.isOwner && (
                              confirmDeleteId === rev.id ? (
                                <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px]">
                                  <span className="font-medium text-red-700">Supprimer ?</span>
                                  <button
                                    type="button"
                                    disabled={deletingId === rev.id}
                                    onClick={() => void handleDeleteReview(rev.id)}
                                    className="font-bold text-red-700 underline disabled:opacity-50"
                                  >
                                    {deletingId === rev.id ? '...' : 'Oui'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="font-semibold text-slate-600 hover:text-slate-900"
                                  >
                                    Non
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditReview(rev)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-[#F8FAFC] hover:text-[#2563EB]"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    Modifier
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(rev.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-[#DC2626]"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    Supprimer
                                  </button>
                                </>
                              )
                            )}
                            <button
                              type="button"
                              disabled={votingReviewId === rev.id}
                              onClick={() => void handleToggleHelpful(rev)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                                rev.hasVotedHelpful
                                  ? 'border-[#93C5FD] bg-[#EFF6FF] text-[#1D4ED8]'
                                  : 'border-[#E2E8F0] bg-white text-slate-600 hover:bg-[#F8FAFC]'
                              }`}
                            >
                              <ThumbsUp className={`h-3 w-3 ${rev.hasVotedHelpful ? 'fill-current' : ''}`} />
                              Utile
                              <span className="tabular-nums">({rev.helpfulCount ?? 0})</span>
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Review submission form */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] p-5 sm:p-6 lg:sticky lg:top-24">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0A2540]">
              <MessageSquare className="h-4 w-4 text-[#2563EB]" />
              Laisser une note &amp; un avis
            </h3>

            {!clientAccount ? (
              <div className="mt-4 space-y-3 text-xs text-slate-600">
                <p>
                  Connectez-vous à votre compte client pour noter, commenter et ajouter des photos sur les produits que vous avez commandés.
                </p>
                <button
                  type="button"
                  onClick={onOpenAccount}
                  className="inline-flex w-full items-center justify-center rounded-xl bg-gradient-to-br from-[#0A2540] to-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-all hover:from-[#2563EB] hover:to-[#1D4ED8]"
                >
                  Me connecter pour donner mon avis
                </button>
              </div>
            ) : !hasPurchased ? (
              <div className="mt-4 space-y-2 rounded-2xl border border-[#E2E8F0] bg-white p-4 text-xs text-slate-600">
                <div className="flex items-center gap-2 font-bold text-[#0A2540]">
                  <Lock className="h-4 w-4 text-[#F97316]" />
                  Réservé aux acheteurs vérifiés
                </div>
                <p>
                  Connecté en tant que <strong>{clientAccount.name}</strong>. Vous devez avoir commandé ce produit pour publier une note, un commentaire et des photos vérifiées.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                <div className="flex items-center justify-between rounded-xl bg-[#DCFCE7]/70 px-3 py-2 text-[11px] font-semibold text-[#15803D]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Achat vérifié sur votre compte
                  </span>
                  {alreadyReviewed && <span>Nouveau retour</span>}
                </div>

                {/* Star selector */}
                <div>
                  <label className="block text-xs font-semibold text-[#0A2540]">
                    Votre note ({activeStarValue}/5 — {RATING_LABELS[activeStarValue]})
                  </label>
                  <div className="mt-2 flex items-center gap-1" role="radiogroup" aria-label="Note de 1 à 5 étoiles">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        role="radio"
                        aria-checked={rating === star}
                        aria-label={`${star} étoile${star > 1 ? 's' : ''}`}
                        onMouseEnter={() => setHoverRating(star)}
                        onMouseLeave={() => setHoverRating(null)}
                        onClick={() => setRating(star)}
                        className="rounded-lg p-1 transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                      >
                        <Star
                          className={`h-7 w-7 transition-colors ${
                            star <= activeStarValue
                              ? 'fill-[#FACC15] text-[#FACC15]'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Title */}
                <div>
                  <label htmlFor="review-title-input" className="block text-xs font-semibold text-[#0A2540]">
                    Titre de votre avis
                  </label>
                  <input
                    id="review-title-input"
                    type="text"
                    maxLength={120}
                    placeholder="Ex : Qualité conforme et livraison rapide"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs text-[#0A2540] outline-none focus:border-[#2563EB]"
                  />
                </div>

                {/* Comment */}
                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="review-comment-input" className="block text-xs font-semibold text-[#0A2540]">
                      Commentaire
                    </label>
                    <span className="text-[10px] tabular-nums text-slate-400">
                      {comment.length}/1500
                    </span>
                  </div>
                  <textarea
                    id="review-comment-input"
                    rows={3}
                    maxLength={1500}
                    placeholder="Partagez votre expérience avec ce produit..."
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    required
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs text-[#0A2540] outline-none focus:border-[#2563EB]"
                  />
                </div>

                {/* Photo upload */}
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-[#0A2540]">
                      Photos (optionnel, max {MAX_PHOTOS})
                    </label>
                    <span className="text-[10px] font-medium tabular-nums text-slate-400">
                      {photos.length}/{MAX_PHOTOS}
                    </span>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={(e) => void handleFilesSelected(e)}
                    className="hidden"
                  />

                  <div className="mt-2 flex flex-wrap gap-2">
                    {photos.map((url) => {
                      const src = resolveReviewPhotoSrc(url);
                      if (!src) return null;
                      return (
                        <div
                          key={url}
                          className="relative h-16 w-16 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white"
                        >
                          <img src={src} alt="Aperçu photo avis" className="h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => removePhoto(url)}
                            aria-label="Retirer cette photo"
                            className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#0A2540]/80 text-white transition-colors hover:bg-[#DC2626]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}

                    {photos.length < MAX_PHOTOS && (
                      <button
                        type="button"
                        disabled={uploadingPhotos > 0}
                        onClick={() => fileInputRef.current?.click()}
                        className="flex h-16 w-16 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#CBD5E1] bg-white text-[10px] font-semibold text-slate-500 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] disabled:opacity-60"
                      >
                        {uploadingPhotos > 0 ? (
                          <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                        ) : (
                          <Camera className="h-4 w-4" />
                        )}
                        <span>{uploadingPhotos > 0 ? 'Envoi...' : 'Ajouter'}</span>
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 text-[10px] text-slate-400">
                    JPG, PNG ou WebP · redimensionnées automatiquement.
                  </p>
                  {photoError && (
                    <p className="mt-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-[#DC2626]">
                      {photoError}
                    </p>
                  )}
                </div>

                {feedback && (
                  <p
                    className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                      feedback.type === 'success'
                        ? 'bg-emerald-50 text-[#15803D]'
                        : 'bg-red-50 text-[#DC2626]'
                    }`}
                  >
                    {feedback.text}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || uploadingPhotos > 0}
                  className="w-full rounded-xl bg-gradient-to-br from-[#0A2540] to-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-all hover:from-[#2563EB] hover:to-[#1D4ED8] disabled:opacity-60"
                >
                  {submitting ? 'Publication...' : 'Publier mon avis'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox Modal */}
      {currentLightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Aperçu photo avis client"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setLightboxPhotos([])}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-[#0A2540] text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <StarRatingRow value={currentLightbox.rating} sizeClass="h-3.5 w-3.5" />
                  {currentLightbox.verifiedPurchase && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      <ShieldCheck className="h-3 w-3" />
                      Achat vérifié
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs font-semibold text-white">
                  {currentLightbox.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhotos([])}
                aria-label="Fermer la galerie"
                className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative flex flex-1 items-center justify-center bg-black/50 p-4">
              <img
                src={currentLightbox.src}
                alt={currentLightbox.title}
                className="max-h-[65vh] w-auto max-w-full rounded-lg object-contain"
              />
              {lightboxPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((i) => (i - 1 + lightboxPhotos.length) % lightboxPhotos.length)
                    }
                    aria-label="Photo précédente"
                    className="absolute left-3 rounded-full bg-black/60 p-2 text-white transition-colors hover:bg-black/80"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxIndex((i) => (i + 1) % lightboxPhotos.length)}
                    aria-label="Photo suivante"
                    className="absolute right-3 rounded-full bg-black/60 p-2 text-white transition-colors hover:bg-black/80"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 px-4 py-2.5 text-[11px] text-slate-300">
              <span>
                Par <strong className="text-white">{currentLightbox.authorName}</strong> ·{' '}
                {new Date(currentLightbox.createdAt).toLocaleDateString('fr-FR')}
              </span>
              <span className="tabular-nums">
                {lightboxIndex + 1} / {lightboxPhotos.length}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
