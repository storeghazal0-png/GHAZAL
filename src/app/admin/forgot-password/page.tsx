'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { 
  KeyRound, Mail, ArrowRight, CheckCircle2, AlertCircle, RefreshCw, Eye, EyeOff, ShieldCheck, Sparkles, Lock
} from 'lucide-react';
import { requestPasswordResetCode, verifyPasswordResetCode } from '@/actions/auth';

export default function AdminForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Countdown timer for resend
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Step 1: Request Code
  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('يرجى إدخال بريد إلكتروني صحيح');
      return;
    }

    setIsLoading(true);
    try {
      const res = await requestPasswordResetCode(cleanEmail);
      if (res.success) {
        setSuccessMessage(res.message || 'تم إرسال كود التحقق بنجاح');
        setStep(2);
        setResendCooldown(60);
      } else {
        setErrorMessage(res.error || 'فشل إرسال كود التحقق');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'حدث خطأ في الاتصال بالسيرفر');
    } finally {
      setIsLoading(false);
    }
  };

  // Resend code action
  const handleResend = async () => {
    if (resendCooldown > 0 || isLoading) return;
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const res = await requestPasswordResetCode(email);
      if (res.success) {
        setSuccessMessage('تمت إعادة إرسال كود جديد إلى بريدك الإلكتروني بنجاح');
        setResendCooldown(60);
      } else {
        setErrorMessage(res.error || 'فشل إعادة الإرسال');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'تعذر إعادة الإرسال حالياً');
    } finally {
      setIsLoading(false);
    }
  };

  // Step 2: Verify & Reset Password
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanCode = code.trim();
    if (!cleanCode || cleanCode.length < 4) {
      setErrorMessage('يرجى إدخال كود التحقق المكوّن من 6 أرقام');
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      setErrorMessage('كلمة المرور الجديدة يجب أن تكون 6 خانات أو أكثر');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('كلمتا المرور غير متطابقتين، يرجى التأكد وإعادة الإدخال');
      return;
    }

    setIsLoading(true);
    try {
      const res = await verifyPasswordResetCode({
        email,
        code: cleanCode,
        newPassword
      });

      if (res.success) {
        setStep(3);
        setTimeout(() => {
          router.push('/admin/login');
        }, 3000);
      } else {
        setErrorMessage(res.error || 'فشل تعيين كلمة المرور');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'حدث خطأ غير متوقع');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-radial from-zinc-900 via-zinc-950 to-black px-4 py-8 relative overflow-hidden" dir="rtl">
      {/* Background Glows */}
      <div className="absolute top-1/4 -right-20 w-80 h-80 bg-[#E6007E]/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -left-20 w-80 h-80 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-md w-full relative z-10">
        
        {/* Brand Card */}
        <div className="bg-zinc-900/90 backdrop-blur-xl border border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
          
          {/* Header */}
          <div className="flex flex-col items-center text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#E6007E]/20 to-purple-500/20 border border-[#E6007E]/40 flex items-center justify-center mb-3 shadow-inner">
              <KeyRound className="w-8 h-8 text-[#E6007E]" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pink-500/10 border border-pink-500/20 text-[#ff66b2] text-[11px] font-bold mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>استعادة حساب الإدارة الآمن</span>
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-white font-heading">
              {step === 1 && 'نسيت كلمة المرور؟'}
              {step === 2 && 'أدخل كود التحقق وكلمة المرور'}
              {step === 3 && 'تم تغيير كلمة المرور بنجاح!'}
            </h1>

            <p className="text-xs text-zinc-400 mt-1 max-w-xs leading-relaxed">
              {step === 1 && 'أدخل البريد الإلكتروني المسجل لحسابك كمسؤول لإرسال كود التحقق السري عبر خدمة Resend.'}
              {step === 2 && `تم إرسال كود التحقق إلى البريد (${email}). يرجى التحقق من صندوق الوارد.`}
              {step === 3 && 'تم تحديث كلمة المرور وتأمين حسابك بنجاح. جاري تحويلك لصفحة تسجيل الدخول...'}
            </p>
          </div>

          {/* Stepper Progress */}
          <div className="flex items-center justify-center gap-2 pt-1 pb-2">
            <div className={`h-1.5 rounded-full transition-all duration-300 ${step >= 1 ? 'w-10 bg-[#E6007E]' : 'w-4 bg-zinc-700'}`} />
            <div className={`h-1.5 rounded-full transition-all duration-300 ${step >= 2 ? 'w-10 bg-[#E6007E]' : 'w-4 bg-zinc-700'}`} />
            <div className={`h-1.5 rounded-full transition-all duration-300 ${step >= 3 ? 'w-10 bg-emerald-500' : 'w-4 bg-zinc-700'}`} />
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 font-bold flex items-start gap-2 animate-fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Success Banner */}
          {successMessage && step === 2 && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 font-bold flex items-start gap-2 animate-fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* STEP 1: Enter Email Form */}
          {step === 1 && (
            <form onSubmit={handleRequestCode} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  البريد الإلكتروني للأدمن:
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-500 absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@ghazal.jo أو storeghazal0@gmail.com"
                    className="w-full ps-10 pe-4 py-2.5 bg-zinc-800/80 border border-zinc-700 focus:border-[#E6007E] rounded-xl text-xs text-white font-mono outline-none transition"
                    dir="ltr"
                  />
                </div>
                <span className="text-[11px] text-zinc-500 block mt-1">
                  💡 سيتم إرسال رمز الأمان المكوّن من 6 أرقام إلى هذا البريد فوراً.
                </span>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 bg-gradient-to-r from-[#E6007E] to-[#C4006B] hover:from-[#c4006b] hover:to-[#a10057] disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-lg shadow-pink-600/25 transition cursor-pointer flex items-center justify-center gap-2 active:scale-98"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>جاري إرسال الكود عبر Resend...</span>
                  </>
                ) : (
                  <>
                    <span>إرسال كود التحقق السري</span>
                    <ArrowRight className="w-4 h-4 rotate-180" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* STEP 2: Enter Code & New Password */}
          {step === 2 && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-zinc-300">
                    كود التحقق السري (6 أرقام):
                  </label>
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={resendCooldown > 0 || isLoading}
                    className="text-[11px] font-bold text-[#ff66b2] hover:underline disabled:text-zinc-500 disabled:no-underline cursor-pointer"
                  >
                    {resendCooldown > 0 ? `إعادة الإرسال بعد (${resendCooldown} ثانية)` : 'إعادة إرسال الكود'}
                  </button>
                </div>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="1 2 3 4 5 6"
                  className="w-full text-center tracking-[8px] py-3 bg-zinc-800/90 border border-[#E6007E]/50 focus:border-[#E6007E] rounded-xl text-lg font-mono font-black text-white outline-none shadow-inner"
                  dir="ltr"
                />
              </div>

              {/* New Password with Eye Toggle */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  كلمة المرور الجديدة:
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full ps-10 pe-10 py-2.5 bg-zinc-800/80 border border-zinc-700 focus:border-[#E6007E] rounded-xl text-xs text-white outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 p-1 cursor-pointer"
                    title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Confirm Password with Eye Toggle */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  تأكيد كلمة المرور الجديدة:
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-500 absolute start-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full ps-10 pe-10 py-2.5 bg-zinc-800/80 border border-zinc-700 focus:border-[#E6007E] rounded-xl text-xs text-white outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 p-1 cursor-pointer"
                    title={showConfirmPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 bg-gradient-to-r from-[#E6007E] to-[#C4006B] hover:from-[#c4006b] hover:to-[#a10057] disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-lg shadow-pink-600/25 transition cursor-pointer flex items-center justify-center gap-2 active:scale-98"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>جاري تحديث كلمة المرور...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>تأكيد وحفظ كلمة المرور الجديدة</span>
                  </>
                )}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-[11px] text-zinc-400 hover:text-zinc-300 underline cursor-pointer"
                >
                  تغيير البريد الإلكتروني ({email})
                </button>
              </div>
            </form>
          )}

          {/* STEP 3: Success Screen */}
          {step === 3 && (
            <div className="py-6 text-center space-y-4 animate-fade-in">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center mx-auto text-emerald-400 shadow-lg shadow-emerald-500/20">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <p className="text-sm font-bold text-emerald-400">
                تم تغيير كلمة المرور بنجاح تام!
              </p>
              <p className="text-xs text-zinc-400">
                يمكنك الآن تسجيل الدخول إلى لوحة الإدارة بكلمة المرور الجديدة. جاري توجيهك...
              </p>
              <div className="pt-2">
                <Link
                  href="/admin/login"
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-xs transition"
                >
                  <span>الانتقال لتسجيل الدخول فوراً</span>
                  <ArrowRight className="w-4 h-4 rotate-180" />
                </Link>
              </div>
            </div>
          )}

          {/* Back to Login Footer */}
          <div className="pt-4 border-t border-zinc-800/80 text-center">
            <Link
              href="/admin/login"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-[#ff66b2] transition"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة إلى صفحة تسجيل الدخول</span>
            </Link>
          </div>

        </div>

        {/* Footer Copyright */}
        <p className="text-center text-[11px] text-zinc-600 mt-6">
          نظام غزل المركزي لإدارة مستحضرات التجميل • حماية مشفرة
        </p>

      </div>
    </div>
  );
}
