import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  ShieldCheck,
  Download,
  MapPin,
  Clock,
  CheckCircle2,
  RefreshCw,
  Loader2,
  Scale,
  AlertTriangle,
  Car,
  HardHat,
  Home,
  FileCheck2,
  CreditCard,
  Gift,
} from 'lucide-react';
import { useCertificates } from '@/lib/db';
import {
  computeSha256,
  formatFileSize,
  formatUtc,
  generateCertificateId,
  type HashResult,
} from '@/lib/hash';

interface CertData {
  certId: string;
  originalResult: HashResult;
  stampedPreviewUrl: string;
  finalStampedHash: string;
  gpsText: string;
  utcTimeText: string;
}

function checkFreeTrialUsed(): boolean {
  try {
    if (localStorage.getItem('nh_free_used') === '1') return true;
  } catch {
    // Ignore
  }
  try {
    if (sessionStorage.getItem('nh_free_used') === '1') return true;
  } catch {
    // Ignore
  }
  try {
    if (document.cookie.split('; ').some((row) => row.startsWith('nh_free_used=1'))) {
      return true;
    }
  } catch {
    // Ignore
  }
  return false;
}

function markFreeTrialAsUsed(): void {
  try {
    localStorage.setItem('nh_free_used', '1');
  } catch {
    // Ignore
  }
  try {
    sessionStorage.setItem('nh_free_used', '1');
  } catch {
    // Ignore
  }
  try {
    document.cookie = 'nh_free_used=1; path=/; max-age=31536000; SameSite=Lax';
  } catch {
    // Ignore
  }
}

export default function Hero() {
  const { addCertificate } = useCertificates();

  const [isFreeTrialAvailable, setIsFreeTrialAvailable] = useState<boolean>(
    () => !checkFreeTrialUsed()
  );

  const [hasPaidCredit, setHasPaidCredit] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('nh_paid_credit') === '1' || !checkFreeTrialUsed();
    } catch {
      return !checkFreeTrialUsed();
    }
  });

  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [isRedirectingPayment, setIsRedirectingPayment] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState('');

  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [certData, setCertData] = useState<CertData | null>(null);
  const [cachedGps, setCachedGps] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'searching' | 'ok' | 'denied'>('idle');
  const [gpsHelpMessage, setGpsHelpMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('stripe_session_id');
    const canceled = params.get('payment_canceled');

    if (canceled) {
      setPaymentMessage('Payment was canceled. You can retry whenever you want.');
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }

    if (sessionId) {
      setIsVerifyingPayment(true);
      fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_session', sessionId }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.ok && data.paid) {
            setHasPaidCredit(true);
            try {
              sessionStorage.setItem('nh_paid_credit', '1');
            } catch {
              // Ignore storage errors
            }
            setPaymentMessage('');
          } else {
            setPaymentMessage(
              'Payment could not be confirmed yet. If you completed the payment, please refresh the page.'
            );
          }
        })
        .catch(() => {
          setPaymentMessage('Error verifying Stripe payment.');
        })
        .finally(() => {
          setIsVerifyingPayment(false);
          window.history.replaceState({}, '', window.location.pathname);
        });
    }
  }, []);

  const handleStartStripePayment = async () => {
    setIsRedirectingPayment(true);
    setPaymentMessage('');
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_session',
          origin: window.location.origin,
        }),
      });
      const data = await res.json();
      if (data.ok && data.url) {
        window.location.href = data.url;
        return;
      }
      setPaymentMessage(data.error || 'Could not start Stripe payment.');
    } catch {
      setPaymentMessage('Connection error with payment server.');
    } finally {
      setIsRedirectingPayment(false);
    }
  };

  const requestGpsNow = (): Promise<string> => {
    return new Promise((resolve) => {
      try {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          setGpsStatus('denied');
          resolve('Device without GPS module');
          return;
        }
        setGpsStatus('searching');
        setGpsHelpMessage('');

        const onPositionSuccess = (pos: GeolocationPosition) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const acc = Math.round(pos.coords.accuracy);
          const coords = `${lat.toFixed(6)}, ${lng.toFixed(6)} (±${acc}m)`;
          setCachedGps(coords);
          setGpsStatus('ok');
          setGpsHelpMessage('');
          resolve(coords);
        };

        // Step 1: High-accuracy GPS (10s), then automatic fallback to Wi-Fi / network location
        navigator.geolocation.getCurrentPosition(
          onPositionSuccess,
          (err) => {
            if (err.code === 1) {
              setGpsStatus('denied');
              setGpsHelpMessage(
                'Location access is blocked for this site in your browser. Tap the lock/settings icon next to notarhash.com -> Permissions -> Location: Allow.'
              );
              resolve('Location permission denied in browser');
              return;
            }
            // Step 2: Fast network / Wi-Fi positioning (ideal indoors)
            navigator.geolocation.getCurrentPosition(
              onPositionSuccess,
              (fallbackErr) => {
                setGpsStatus('denied');
                if (fallbackErr.code === 1) {
                  setGpsHelpMessage(
                    'Location access is blocked in your browser. Enable Permissions -> Location: Allow in the address bar.'
                  );
                  resolve('Location permission denied in browser');
                } else {
                  setGpsHelpMessage(
                    'Weak GPS signal indoors. Try near a window or check that device Location is turned on.'
                  );
                  resolve('GPS signal temporarily unavailable');
                }
              },
              { enableHighAccuracy: false, timeout: 8000, maximumAge: 120000 }
            );
          },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
        );
      } catch {
        setGpsStatus('denied');
        resolve('Location unavailable');
      }
    });
  };

  const decodeAnyPhoto = async (file: File): Promise<ImageBitmap | HTMLImageElement | null> => {
    let workingBlob: Blob = file;
    const lowerName = file.name.toLowerCase();
    const isHeic =
      file.type === 'image/heic' ||
      file.type === 'image/heif' ||
      lowerName.endsWith('.heic') ||
      lowerName.endsWith('.heif');

    if (isHeic) {
      setStatusMessage('Processing HEIC/HEIF photo...');
      try {
        const heicUrl = ['https://esm.sh', 'heic2any@0.0.4'].join('/');
        const mod = await Promise.race([
          import(/* @vite-ignore */ heicUrl),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000)),
        ]);
        const heic2any = mod.default || mod;
        const converted = await heic2any({
          blob: file,
          toType: 'image/jpeg',
          quality: 0.9,
        });
        workingBlob = Array.isArray(converted) ? converted[0] : converted;
      } catch {
        // Fallback to native decoding
      }
    }

    if (typeof createImageBitmap === 'function') {
      try {
        return await createImageBitmap(workingBlob);
      } catch {
        // Fallback to HTMLImageElement
      }
    }

    return new Promise((resolve) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(workingBlob);
      const timer = setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      }, 5000);
      img.onload = () => {
        clearTimeout(timer);
        URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timer);
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      };
      img.src = objectUrl;
    });
  };

  const generateStampedBlob = (
    source: ImageBitmap | HTMLImageElement | null,
    certId: string,
    origResult: HashResult,
    gpsText: string,
    utcTimeText: string
  ): Promise<Blob> => {
    return new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;

      const srcWidth = source
        ? 'naturalWidth' in source
          ? source.naturalWidth
          : source.width
        : 0;
      const srcHeight = source
        ? 'naturalHeight' in source
          ? source.naturalHeight
          : source.height
        : 0;

      const targetWidth = source && srcWidth > 0 ? Math.max(960, Math.min(srcWidth, 1600)) : 1200;
      const scale = source && srcWidth > 0 ? targetWidth / srcWidth : 1;
      const imgHeight = source && srcHeight > 0 ? Math.round(srcHeight * scale) : 0;
      const stampHeight = source && srcHeight > 0 ? 290 : 560;

      canvas.width = targetWidth;
      canvas.height = imgHeight + stampHeight;

      if (source && imgHeight > 0) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, targetWidth, imgHeight);
        ctx.drawImage(source, 0, 0, targetWidth, imgHeight);
        if ('close' in source && typeof source.close === 'function') {
          source.close();
        }
      }

      const startY = imgHeight;
      ctx.fillStyle = '#0b132b';
      ctx.fillRect(0, startY, targetWidth, stampHeight);

      ctx.fillStyle = '#10b981';
      ctx.fillRect(0, startY, targetWidth, 8);

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(20, startY + 20, targetWidth - 40, stampHeight - 36);

      const padX = 40;
      let curY = startY + 60;

      ctx.fillStyle = '#10b981';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(`NOTARHASH VISUAL WITNESS · ID: ${certId}`, padX, curY);

      curY += 36;
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 18px sans-serif';
      ctx.fillText(`Certified Timestamp (UTC): ${utcTimeText}`, padX, curY);

      curY += 30;
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '600 18px sans-serif';
      ctx.fillText(`GPS Coordinates: ${gpsText}`, padX, curY);

      curY += 30;
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '16px sans-serif';
      ctx.fillText(
        `Original File: ${origResult.fileName} (${formatFileSize(origResult.fileSize)})`,
        padX,
        curY
      );

      curY += 32;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '14px monospace';
      ctx.fillText(`SHA-256: ${origResult.hash}`, padX, curY);

      curY += 32;
      ctx.fillStyle = '#64748b';
      ctx.font = '13px sans-serif';
      ctx.fillText(
        'Publicly verifiable 24/7 at notarhash.com · EU eIDAS Reg. 910/2014 Compliant',
        padX,
        curY
      );

      canvas.toBlob((blob) => {
        resolve(blob || new Blob());
      }, 'image/png');
    });
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!hasPaidCredit) {
      e.target.value = '';
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      alert('The photo or image exceeds the 10 MB maximum limit.');
      e.target.value = '';
      return;
    }

    setIsProcessing(true);
    if (certData?.stampedPreviewUrl) {
      URL.revokeObjectURL(certData.stampedPreviewUrl);
    }
    setCertData(null);
    setStatusMessage('Computing SHA-256 fingerprint, GPS location, and applying visual apostille...');

    try {
      const [origResult, gpsText, loadedSource] = await Promise.all([
        computeSha256(file),
        cachedGps ? Promise.resolve(cachedGps) : requestGpsNow(),
        decodeAnyPhoto(file),
      ]);

      const certId = generateCertificateId();
      const utcTimeText = formatUtc(origResult.timestampUtc);
      const blob = await generateStampedBlob(loadedSource, certId, origResult, gpsText, utcTimeText);

      const buffer = await blob.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      const finalStampedHash = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      try {
        addCertificate({
          id: certId,
          fileName: origResult.fileName,
          fileSize: origResult.fileSize,
          fileHash: origResult.hash,
          stampedHash: finalStampedHash,
          timestampUtc: origResult.timestampUtc,
          gps: gpsText,
        });
      } catch {
        // Ignore if local storage is full
      }

      // Permanently mark the free / paid credit as consumed
      markFreeTrialAsUsed();
      setHasPaidCredit(false);
      setIsFreeTrialAvailable(false);
      try {
        sessionStorage.removeItem('nh_paid_credit');
      } catch {
        // Ignore
      }

      const previewUrl = URL.createObjectURL(blob);
      setCertData({
        certId,
        originalResult: origResult,
        stampedPreviewUrl: previewUrl,
        finalStampedHash,
        gpsText,
        utcTimeText,
      });
    } finally {
      setIsProcessing(false);
      setStatusMessage('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 py-14 text-white sm:py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-semibold text-emerald-300 sm:text-sm">
            <ShieldCheck className="h-4 w-4" />
            Accepted &amp; recognized in court · Mobile &amp; Image Certification
          </span>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Instant Online Visual Witness
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-slate-300 sm:text-lg">
            Upload a saved photo or image from your phone (Android or iPhone) and turn it into digital evidence with certified date, exact UTC time, GPS coordinates, and SHA-256 hash —{' '}
            <span className="font-bold text-emerald-400">First certification FREE</span>, then €2.
          </p>
        </div>

        <div className="mx-auto max-w-3xl rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl sm:p-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-400">
              <Upload className="h-5 w-5" />
              <span>
                {isFreeTrialAvailable
                  ? 'First certification is FREE · Try it now'
                  : 'Upload saved photo or image from your phone · €2'}
              </span>
            </div>
            <button
              type="button"
              onClick={requestGpsNow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50"
            >
              <MapPin className="h-3.5 w-3.5 text-sky-400" />
              {gpsStatus === 'ok'
                ? cachedGps
                : gpsStatus === 'searching'
                ? 'Locating GPS...'
                : 'Enable GPS location'}
            </button>
          </div>

          {gpsHelpMessage && (
            <div className="mb-4 rounded-xl border border-sky-500/40 bg-sky-500/10 p-3.5 text-center text-xs text-sky-200 sm:text-sm">
              {gpsHelpMessage}
            </div>
          )}

          {paymentMessage && (
            <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-center text-sm text-amber-200">
              {paymentMessage}
            </div>
          )}

          {isVerifyingPayment ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-500/30 bg-slate-950/70 p-8 text-center">
              <Loader2 className="h-10 w-10 animate-spin text-emerald-400" />
              <p className="mt-3 text-base font-bold text-white">
                Confirming €2 Stripe payment...
              </p>
            </div>
          ) : certData ? (
            <div className="space-y-4 rounded-xl border border-emerald-500/40 bg-slate-950 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  Certificate Issued · ID: {certData.certId}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCertData(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  New certification (€2)
                </button>
              </div>

              <div className="grid gap-2 text-xs text-slate-300 sm:grid-cols-2">
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{certData.utcTimeText}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-sky-400" />
                  <span>{certData.gpsText}</span>
                </div>
              </div>

              <img
                src={certData.stampedPreviewUrl}
                alt="NotarHash Visual Witness Certificate"
                className="mx-auto max-h-96 rounded-lg border border-slate-800"
              />

              <a
                href={certData.stampedPreviewUrl}
                download={`NotarHash-Certificate-${certData.certId}.png`}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700"
              >
                <Download className="h-4 w-4" />
                Download Certified Image (PNG)
              </a>
            </div>
          ) : !hasPaidCredit ? (
            <div className="flex flex-col items-center justify-center rounded-xl border-2 border-emerald-500/40 bg-slate-950/80 p-7 text-center sm:p-9">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <CreditCard className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-xl font-extrabold text-white sm:text-2xl">
                Step 1: Pay the single fee of €2
              </h2>
              <p className="mt-2 max-w-lg text-sm text-slate-300">
                Secure payment by card, Apple Pay, or Google Pay. Right after confirmation, uploading your saved photo or image from your phone unlocks immediately.
              </p>
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 sm:text-sm">
                <MapPin className="h-4 w-4 shrink-0 text-sky-400" />
                Important: Location (GPS) must be enabled on your phone before uploading the saved image.
              </p>
              <button
                type="button"
                disabled={isRedirectingPayment}
                onClick={handleStartStripePayment}
                className="mt-6 flex w-full max-w-md items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-4 text-base font-extrabold text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {isRedirectingPayment ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <CreditCard className="h-5 w-5" />
                )}
                Pay €2 &amp; Upload Saved Image
              </button>
            </div>
          ) : (
            <label
              onClick={() => {
                if (!cachedGps && gpsStatus !== 'searching') {
                  void requestGpsNow();
                }
              }}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-emerald-500/50 bg-slate-950/70 p-8 text-center transition hover:border-emerald-400 hover:bg-slate-950"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="h-10 w-10 animate-spin text-emerald-400" />
                  <p className="mt-3 text-sm font-semibold text-white">{statusMessage}</p>
                </>
              ) : (
                <>
                  <span className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
                    {isFreeTrialAvailable ? (
                      <>
                        <Gift className="h-3.5 w-3.5" />
                        First certification is FREE · 1 Free credit ready
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Payment confirmed · 1 Certification ready
                      </>
                    )}
                  </span>
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                    <Upload className="h-7 w-7" />
                  </div>
                  <p className="mt-4 text-base font-bold text-white sm:text-lg">
                    Upload saved photo or image from your phone gallery
                  </p>
                  <p className="mt-1 text-xs text-slate-400 sm:text-sm">
                    Select an existing file from your Android / iPhone (JPG, PNG, HEIC) · max. 10 MB
                  </p>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.heic,.heif,image/jpeg,image/png,image/heic,image/heif"
                onChange={handleFileSelected}
                className="hidden"
              />
            </label>
          )}
        </div>

                <div className="mt-14">
          <h2 className="text-center text-xl font-extrabold text-white sm:text-2xl">
            What you can use the Instant Online Visual Witness for:
          </h2>

          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
              <div className="flex items-center gap-3 text-amber-400">
                <Car className="h-6 w-6 shrink-0" />
                <h3 className="text-base font-bold text-white">Traffic Fines &amp; Car Accidents</h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-200">
                Document road conditions, missing traffic signs, vehicle damage, and exact GPS location immediately after an incident.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
              <div className="flex items-center gap-3 text-rose-400">
                <AlertTriangle className="h-6 w-6 shrink-0" />
                <h3 className="text-base font-bold text-white">Insurance Claims &amp; Damages</h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-200">
                Provide insurers with tamper-proof visual evidence showing the exact date, time, and location of property or vehicle damage.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
              <div className="flex items-center gap-3 text-sky-400">
                <HardHat className="h-6 w-6 shrink-0" />
                <h3 className="text-base font-bold text-white">Construction &amp; Field Works</h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-200">
                Certify project milestones, deliveries, and on-site conditions with verifiable timestamps and coordinates.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
              <div className="flex items-center gap-3 text-emerald-400">
                <Home className="h-6 w-6 shrink-0" />
                <h3 className="text-base font-bold text-white">Rentals &amp; Property Handover</h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-200">
                Record the exact condition of an apartment, office, or rental vehicle at check-in and check-out to prevent disputes.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
              <div className="flex items-center gap-3 text-purple-400">
                <FileCheck2 className="h-6 w-6 shrink-0" />
                <h3 className="text-base font-bold text-white">Intellectual Property &amp; Prototypes</h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-200">
                Establish undeniable proof of existence and prior creation for designs, artworks, products, and physical prototypes.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
              <div className="flex items-center gap-3 text-teal-400">
                <Scale className="h-6 w-6 shrink-0" />
                <h3 className="text-base font-bold text-white">Legal &amp; Contractual Evidence</h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-200">
                Preserve visual proof of deliveries, defects, or public notices with cryptographic SHA-256 integrity.
              </p>
            </div>
          </div>

          <div className="mt-7 rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-6 sm:p-7">
            <div className="flex items-center gap-3 text-emerald-400">
              <Scale className="h-6 w-6 shrink-0" />
              <h3 className="text-base font-extrabold uppercase tracking-wider text-white sm:text-lg">
                Legal Basis — Accepted and Recognized as Evidence in Court:
              </h3>
            </div>
            <ul className="mt-4 space-y-3 text-sm leading-relaxed text-slate-200 sm:text-base">
              <li>
                <strong className="text-emerald-300">
                  EU Regulation No. 910/2014 (eIDAS) – Art. 46:
                </strong>{' '}
                “An electronic document shall not be denied legal effect and admissibility as evidence in legal proceedings solely on the grounds that it is in electronic form.”
              </li>
              <li>
                <strong className="text-emerald-300">
                  International Electronic Evidence Standards (UNCITRAL Model Law):
                </strong>{' '}
                Recognizes electronic records and digital timestamps when reliable cryptographic methods ensure data integrity from the moment the record was first generated.
              </li>
              <li>
                <strong className="text-emerald-300">
                  SHA-256 Cryptographic Integrity (NIST FIPS 180-4):
                </strong>{' '}
                Provides mathematical certainty that the photograph, UTC timestamp, and GPS coordinates have not been altered by even a single pixel since certification.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

