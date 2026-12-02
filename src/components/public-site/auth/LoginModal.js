'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { FaTimes, FaPhone, FaEnvelope, FaArrowRight, FaShieldAlt, FaUser, FaUserMd, FaArrowLeft, FaCheckCircle, FaLock } from 'react-icons/fa';
import api from '@/utils/websiteApi';
import dynamic from 'next/dynamic';

const SignupModal = dynamic(
  () => import('@/components/public-site/auth/SignupModal'),
  {
    ssr: false,
  }
);

const LoginModal = ({ isOpen, onClose, onSignupClick, initialUserType = 'patient', onSuccess }) => {
  const [userType, setUserType] = useState(initialUserType);
  const [loginMethod, setLoginMethod] = useState('phone');
  const [formData, setFormData] = useState({
    phone_number: '',
    email: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isAnimating, setIsAnimating] = useState(false);
  const [step, setStep] = useState('login'); // 'login' | 'otp' | 'success'
  const [userId, setUserId] = useState(null);
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [resendTimer, setResendTimer] = useState(30);
  const [canResend, setCanResend] = useState(false);
  const [isUnverifiedAccount, setIsUnverifiedAccount] = useState(false);
  const otpRefs = useRef([]);
  const timerRef = useRef(null);
  const router = useRouter();

  const handleOpenSignup = (e) => {
    e?.preventDefault();
    onSignupClick?.(e);
  };

  const handleModalClose = () => {
    setFormData({
      phone_number: '',
      email: '',
    });
    setError('');
    setSuccessMessage('');
    setStep('login');
    setOtp(['', '', '', '', '', '']);
    setUserId(null);
    onClose?.();
  };

  useEffect(() => {
    if (isOpen) {
      setUserType(initialUserType || 'patient');
      setIsAnimating(true);
      window.scrollTo(0, 0);
      document.body.style.overflow = 'hidden';
      // Reset form data so fields are completely blank on open/reopen
      setFormData({
        phone_number: '',
        email: '',
      });
      setError('');
      setSuccessMessage('');
      setStep('login');
      setOtp(['', '', '', '', '', '']);
      setUserId(null);
    } else {
      document.body.style.overflow = 'unset';
      // Reset state and clear form data when modal closes
      setFormData({
        phone_number: '',
        email: '',
      });
      setStep('login');
      setOtp(['', '', '', '', '', '']);
      setError('');
      setSuccessMessage('');
      setUserId(null);
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      document.body.style.overflow = 'unset';
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isOpen, initialUserType]);

  const startResendTimer = () => {
    setCanResend(false);
    setResendTimer(30);
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setResendTimer((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          setCanResend(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'phone_number') {
      const digits = value.replace(/\D/g, '');
      const clean = digits.length > 10 ? digits.slice(-10) : digits;
      setFormData(prev => ({ ...prev, [name]: clean }));
      return;
    }
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  // Step 1: Send OTP
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    if (loginMethod === 'phone') {
      const digitsOnly = String(formData.phone_number || '').replace(/\D/g, '');
      let cleanPhone = digitsOnly;
      if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
        cleanPhone = digitsOnly.slice(2);
      }
      if (cleanPhone.length !== 10 || !/^[6-9]\d{9}$/.test(cleanPhone)) {
        setError('Please enter a valid 10-digit mobile number');
        return;
      }
    } else {
      const cleanEmail = String(formData.email || '').trim().toLowerCase();
      if (!cleanEmail) {
        setError('Please enter your email address');
        return;
      }
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!emailRegex.test(cleanEmail)) {
        setError('Please enter a valid email address (e.g. name@example.com)');
        return;
      }
    }

    setLoading(true);
    try {
      const payload = loginMethod === 'phone'
        ? { phone_number: formData.phone_number }
        : { email: formData.email.trim().toLowerCase() };
      const endpoint = userType === 'doctor' ? '/website/auth/doctor/login' : '/website/auth/patient/login';
      const response = await api.post(endpoint, payload);

      if (response.success) {
        setUserId(response.data.user_id);
        if (response.data.role) {
          setUserType(response.data.role);
          sessionStorage.setItem('loginUserType', response.data.role);
        }
        setIsUnverifiedAccount(response.data.is_verified === false);
        setSuccessMessage(
          response.data?.message || (loginMethod === 'email' ? `OTP sent to ${formData.email}` : `OTP sent successfully.`)
        );
        // Store in session for fallback
        if (loginMethod === 'phone') {
          sessionStorage.setItem('loginPhoneNumber', formData.phone_number);
        } else {
          sessionStorage.setItem('loginEmail', formData.email.trim().toLowerCase());
        }
        sessionStorage.setItem('loginMethod', loginMethod);
        sessionStorage.setItem('loginUserType', userType);
        sessionStorage.setItem('userId', response.data.user_id);
        // Move to OTP step
        setStep('otp');
        setOtp(['', '', '', '', '', '']);
        startResendTimer();
        setTimeout(() => otpRefs.current[0]?.focus(), 100);
      } else {
        throw new Error(response.error || 'Login failed');
      }
    } catch (err) {
      setError(err.message || 'An error occurred during login');
    } finally {
      setLoading(false);
    }
  };

  // OTP input handlers
  const handleOtpChange = (value, index) => {
    const cleaned = String(value).replace(/\D/g, '');
    if (!cleaned && value !== '') {
      const newOtp = [...otp];
      newOtp[index] = '';
      setOtp(newOtp);
      return;
    }

    // If multiple digits pasted or autofilled by browser
    if (cleaned.length > 1) {
      const digits = cleaned.slice(0, 6).split('');
      const newOtp = [...otp];
      digits.forEach((d, i) => {
        if (i < 6) newOtp[i] = d;
      });
      setOtp(newOtp);
      const focusIndex = Math.min(digits.length, 5);
      otpRefs.current[focusIndex]?.focus();
      return;
    }

    // Single digit input
    const char = cleaned.slice(-1);
    const newOtp = [...otp];
    newOtp[index] = char;
    setOtp(newOtp);

    if (char !== '' && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (e, index) => {
    if (e.key === 'Backspace') {
      if (!otp[index] && index > 0) {
        const newOtp = [...otp];
        newOtp[index - 1] = '';
        setOtp(newOtp);
        otpRefs.current[index - 1]?.focus();
      } else if (otp[index]) {
        const newOtp = [...otp];
        newOtp[index] = '';
        setOtp(newOtp);
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const pasteData = e.clipboardData?.getData('text') || '';
    const digits = pasteData.replace(/\D/g, '').slice(0, 6).split('');
    if (digits.length > 0) {
      const newOtp = [...otp];
      digits.forEach((d, i) => {
        if (i < 6) newOtp[i] = d;
      });
      setOtp(newOtp);
      const focusIndex = Math.min(digits.length, 5);
      otpRefs.current[focusIndex]?.focus();
    }
  };

  // Step 2: Verify OTP
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    const otpValue = otp.join('');
    if (otpValue.length !== 6) {
      setError('Please enter a valid 6-digit OTP');
      return;
    }

    setLoading(true);
    try {
      const response = await api.post('/website/auth/validate-otp', {
        user_id: userId || undefined,
        phone_number: loginMethod === 'phone' ? formData.phone_number : undefined,
        email: loginMethod === 'email' ? formData.email : undefined,
        role: userType || undefined,
        otp: otpValue,
      });

      if (response.success) {
        setStep('success');
        const { user_id, role, user } = response.data || {};
        const effectiveRole = role || userType || 'patient';
        const activeRole = effectiveRole === 'admin' ? 'patient' : effectiveRole;

        if (typeof window !== 'undefined') {
          if (response.data?.token) localStorage.setItem('authToken', response.data.token);
          if (user_id) localStorage.setItem('userId', String(user_id));
          localStorage.setItem('userRole', activeRole);

          const sanitizedName = user?.details?.full_name && !user.details.full_name.toLowerCase().includes("administrator") 
            ? user.details.full_name 
            : (user?.name || "User");
          const userObj = {
            ...user,
            full_name: sanitizedName,
            details: {
              ...(user?.details || {}),
              full_name: sanitizedName,
            }
          };

          localStorage.setItem('userData', JSON.stringify(userObj));
          
          if (activeRole === 'doctor') {
            localStorage.setItem('doctorUser', JSON.stringify(userObj));
            localStorage.removeItem('patientUser');
          } else {
            localStorage.setItem('patientUser', JSON.stringify(userObj));
            if (activeRole !== 'patient') {
              localStorage.setItem(`${activeRole}User`, JSON.stringify(userObj));
            }
          }

          if (user_id) {
            document.cookie = `session_id=${user_id}; path=/; max-age=2592000; SameSite=Lax`;
          }
          sessionStorage.removeItem('loginPhoneNumber');
          sessionStorage.removeItem('loginEmail');
          sessionStorage.removeItem('loginMethod');
          sessionStorage.removeItem('loginUserType');
          sessionStorage.removeItem('registrationPhone');
          sessionStorage.removeItem('userId');

          // Notify Navbar and active components immediately
          window.dispatchEvent(new Event('storage'));
          window.dispatchEvent(new CustomEvent('userProfileUpdated', { detail: user }));
        }

        setTimeout(() => {
          onClose();
          if (onSuccess) {
            onSuccess(response.data);
          } else {
            const storedRedirect = typeof window !== "undefined" ? sessionStorage.getItem("post_login_redirect") : null;
            if (activeRole === 'doctor' || role === 'doctor') {
              sessionStorage.removeItem("post_login_redirect");
              if (storedRedirect && (storedRedirect.startsWith("/doctor") || storedRedirect.startsWith("/appointments/"))) {
                router.push(storedRedirect);
              } else {
                router.push("/doctor");
              }
            } else if (storedRedirect) {
              sessionStorage.removeItem("post_login_redirect");
              router.push(storedRedirect);
            } else {
              const redirectPath = activeRole === 'chemist' ? '/chemist/dashboard' : activeRole === 'lab' ? '/lab/dashboard' : '/dashboard';
              router.push(redirectPath);
            }
          }
        }, 1000);
      } else {
        throw new Error(response.error || 'Invalid OTP. Please try again.');
      }
    } catch (err) {
      setError(err.message || 'An error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Resend OTP
  const handleResendOtp = async () => {
    if (!canResend) return;
    try {
      setLoading(true);
      setError('');
      const payload = loginMethod === 'email'
        ? { email: formData.email }
        : { phone_number: formData.phone_number };
      const endpoint = userType === 'doctor' ? '/website/auth/doctor/login' : '/website/auth/patient/login';
      const response = await api.post(endpoint, payload);
      if (response.success) {
        setOtp(['', '', '', '', '', '']);
        startResendTimer();
        otpRefs.current[0]?.focus();
      } else {
        throw new Error(response.error || 'Failed to resend OTP.');
      }
    } catch (err) {
      setError(err.message || 'An error occurred.');
    } finally {
      setLoading(false);
    }
  };

  const identifier = loginMethod === 'phone' ? formData.phone_number : formData.email;
  const maskedIdentifier = loginMethod === 'phone' && identifier.length >= 4
    ? '•'.repeat(identifier.length - 4) + identifier.slice(-4)
    : identifier;
  const filledCount = otp.filter(d => d !== '').length;

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 md:p-6 overflow-y-auto transition-all duration-300 ${isAnimating ? 'opacity-100' : 'opacity-0'}`}
    >
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={handleModalClose} />

      {/* Modal */}
      <div
        className={`relative w-full max-w-sm sm:max-w-md bg-white rounded-2xl shadow-xl overflow-hidden transform transition-all duration-300 ${isAnimating ? 'scale-100 translate-y-0' : 'scale-95 translate-y-4'}`}
        style={{ maxHeight: '85vh' }}
      >
        {/* Close button */}
        <button
          type="button"
          className="absolute right-3 top-3 z-10 p-2 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-700 transition-colors"
          onClick={handleModalClose}
        >
          <FaTimes className="h-4 w-4" />
        </button>

        <div className="p-4 sm:p-5 md:p-6 pt-10 overflow-y-auto" style={{ maxHeight: '85vh' }}>

          {/* ========== STEP 1: LOGIN ========== */}
          {step === 'login' && (
            <>
              {/* Header */}
              <div className="text-center mb-4">
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#0067A1]/10 mb-2">
                  <FaShieldAlt className="w-5 h-5 text-[#0067A1]" />
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-gray-900 mb-1">
                  Welcome to MediConnect
                </h2>
                <p className="text-xs sm:text-sm text-gray-500">
                  Log in or register to book appointments & view health records
                </p>
              </div>

              {/* Mode Switcher: Log In vs Register */}
              <div className="flex bg-gray-100 p-1 rounded-xl mb-4 text-xs sm:text-sm font-semibold">
                <button
                  type="button"
                  className="flex-1 py-2 text-center rounded-lg bg-white text-[#0067A1] shadow-xs cursor-default font-bold"
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={handleOpenSignup}
                  className="flex-1 py-2 text-center rounded-lg text-gray-500 hover:text-gray-900 transition-colors cursor-pointer"
                >
                  Register
                </button>
              </div>

              {/* User Type Selector */}
              <div className="flex gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setUserType('patient')}
                  className={`flex-1 flex flex-col items-center py-3 px-3 rounded-xl border-2 transition-all duration-300 ${
                    userType === 'patient'
                      ? 'border-[#0067A1] bg-[#0067A1]/5 text-[#0067A1]'
                      : 'border-gray-200 bg-white text-gray-500 hover:border-gray-300'
                  }`}
                >
                  <FaUser className={`text-xl mb-1 ${userType === 'patient' ? 'text-[#0067A1]' : 'text-gray-400'}`} />
                  <span className="font-medium text-xs">Patient</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUserType('doctor')}
                  className={`flex-1 flex flex-col items-center py-3 px-3 rounded-xl border-2 transition-all duration-300 ${
                    userType === 'doctor'
                      ? 'border-green-500 bg-green-50 text-green-600'
                      : 'border-gray-200 bg-white text-gray-500 hover:border-gray-300'
                  }`}
                >
                  <FaUserMd className={`text-xl mb-1 ${userType === 'doctor' ? 'text-green-500' : 'text-gray-400'}`} />
                  <span className="font-medium text-xs">Doctor</span>
                </button>
              </div>

              {/* Login Method Toggle */}
              <div className="flex bg-gray-100 rounded-xl p-1 mb-4 text-xs sm:text-sm">
                <button
                  type="button"
                  onClick={() => setLoginMethod('phone')}
                  className={`flex-1 flex items-center justify-center py-2.5 px-3 rounded-lg font-medium transition-all duration-300 ${
                    loginMethod === 'phone' ? 'bg-white text-[#0067A1] shadow-md' : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <FaPhone className="mr-2" /> Phone
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMethod('email')}
                  className={`flex-1 flex items-center justify-center py-2.5 px-3 rounded-lg font-medium transition-all duration-300 ${
                    loginMethod === 'email' ? 'bg-white text-[#0067A1] shadow-md' : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <FaEnvelope className="mr-2" /> Email
                </button>
              </div>

              {/* Error */}
              {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-sm">
                  <p className="text-sm text-red-600 flex items-center">
                    <svg className="w-4 h-4 mr-2 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                    </svg>
                    {error}
                  </p>
                </div>
              )}

              {/* Form */}
              <form onSubmit={handleSubmit} className="space-y-4 text-sm">
                {loginMethod === 'phone' ? (
                  <div className="relative">
                    <label htmlFor="phone_number" className="block text-xs font-medium text-gray-700 mb-1.5">Phone Number</label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                        <FaPhone className="text-gray-400 text-xs" />
                      </div>
                      <input
                        id="phone_number"
                        name="phone_number"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel"
                        maxLength={15}
                        placeholder="Enter 10-digit mobile number"
                        required
                        value={formData.phone_number}
                        onChange={handleChange}
                        className="w-full pl-11 pr-3 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-[#0067A1] focus:border-transparent transition-all text-gray-900 placeholder-gray-400 text-sm"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="relative">
                    <label htmlFor="email" className="block text-xs font-medium text-gray-700 mb-1.5">Email Address</label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                        <FaEnvelope className="text-gray-400 text-xs" />
                      </div>
                      <input
                        id="email"
                        name="email"
                        type="email"
                        placeholder="Enter your email address"
                        required
                        value={formData.email}
                        onChange={handleChange}
                        className="w-full pl-11 pr-3 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-[#0067A1] focus:border-transparent transition-all text-gray-900 placeholder-gray-400 text-sm"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="group w-full py-2.5 px-4 bg-[#0067A1] hover:bg-[#004F7C] text-white text-sm font-semibold rounded-lg shadow-md hover:shadow-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
                >
                  {loading ? (
                    <span className="flex items-center">
                      <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      Sending OTP...
                    </span>
                  ) : (
                    <span className="flex items-center">
                      Send OTP
                      <FaArrowRight className="ml-1.5 text-xs group-hover:translate-x-1 transition-transform" />
                    </span>
                  )}
                </button>
              </form>

              <p className="mt-4 text-center text-[11px] text-gray-500 flex items-center justify-center gap-1.5">
                <FaLock className="w-3 h-3 text-gray-400 shrink-0" />
                <span>Your information is secured with end-to-end encryption</span>
              </p>
            </>
          )}

          {/* ========== STEP 2: OTP VERIFICATION ========== */}
          {step === 'otp' && (
            <>
              {/* Back button */}
              <button
                type="button"
                onClick={() => { setStep('login'); setError(''); setSuccessMessage(''); setOtp(['', '', '', '', '', '']); }}
                className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-[#0067A1] transition-colors mb-4 group"
              >
                <FaArrowLeft className="w-3 h-3 group-hover:-translate-x-0.5 transition-transform" />
                <span>{loginMethod === 'email' ? 'Change Email' : 'Change number'}</span>
              </button>

              {/* Header */}
              <div className="text-center mb-5">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#0067A1] shadow-lg shadow-[#0067A1]/20 mb-3">
                  <FaShieldAlt className="w-5 h-5 text-white" />
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-gray-900 mb-1.5">
                  Enter Verification Code
                </h2>
                <p className="text-sm text-gray-500 mb-2">
                  We sent a 6-digit code to
                </p>
                <div className="inline-flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-full px-4 py-2">
                  {loginMethod === 'email' ? (
                    <FaEnvelope className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <FaPhone className="w-3 h-3 text-emerald-600" />
                  )}
                  <span className="text-sm font-semibold text-emerald-800 tracking-wide">
                    {maskedIdentifier}
                  </span>
                </div>
              </div>

              {/* Success Feedback Banner */}
              {successMessage && (
                <div className="mb-4 flex items-center gap-2.5 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 text-xs text-emerald-800 font-medium">
                  <FaCheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{successMessage}</span>
                </div>
              )}

              {/* Unverified Account Notice */}
              {isUnverifiedAccount && (
                <div className="mb-4 p-3 bg-[#0067A1]/10 border border-[#0067A1]/20 rounded-xl text-xs text-[#0067A1] font-medium flex items-center gap-2">
                  <FaShieldAlt className="w-4 h-4 shrink-0 text-[#0067A1]" />
                  <span>Registration verification pending. Enter the OTP code sent to your {loginMethod === 'email' ? 'email' : 'phone'} to verify your account and log in.</span>
                </div>
              )}

              {/* Error */}
              {error && (
                <div className="mb-4 flex items-center gap-2.5 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                  <svg className="w-4 h-4 text-red-500 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                  <span className="text-sm text-red-700">{error}</span>
                </div>
              )}

              {/* OTP Form */}
              <form onSubmit={handleVerifyOtp}>
                {/* Progress bar */}
                <div className="h-1 bg-gray-100 rounded-full mb-5 overflow-hidden">
                  <div
                    className="h-full bg-[#0067A1] rounded-full transition-all duration-500 ease-out"
                    style={{ width: `${(filledCount / 6) * 100}%` }}
                  />
                </div>

                {/* OTP Inputs */}
                <div className="flex justify-center gap-2 sm:gap-2.5 mb-5">
                  {otp.map((data, index) => (
                    <input
                      key={index}
                      ref={(el) => (otpRefs.current[index] = el)}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete={index === 0 ? "one-time-code" : "off"}
                      maxLength={6}
                      value={data}
                      onChange={(e) => handleOtpChange(e.target.value, index)}
                      onKeyDown={(e) => handleOtpKeyDown(e, index)}
                      onPaste={handlePaste}
                      onFocus={(e) => e.target.select()}
                      className={`
                        w-11 h-13 sm:w-12 sm:h-14
                        text-center text-lg sm:text-xl font-bold text-gray-900
                        rounded-xl border-2 outline-none
                        transition-all duration-200
                        disabled:opacity-50 disabled:cursor-not-allowed
                        ${data
                          ? 'border-teal-400 bg-teal-50/50 shadow-sm'
                          : 'border-gray-200 bg-white hover:border-gray-300'
                        }
                        focus:border-[#0067A1] focus:ring-4 focus:ring-[#0067A1]/10 focus:bg-white focus:-translate-y-0.5 focus:shadow-md
                      `}
                      disabled={loading}
                      aria-label={`OTP digit ${index + 1}`}
                    />
                  ))}
                </div>

                {/* Verify Button */}
                <button
                  type="submit"
                  disabled={loading || filledCount < 6}
                  className={`
                    w-full flex justify-center items-center gap-2 py-3 px-4
                    text-sm font-semibold text-white rounded-xl
                    transition-all duration-300
                    disabled:opacity-40 disabled:cursor-not-allowed
                    ${filledCount >= 6
                      ? 'bg-[#0067A1] hover:bg-[#004F7C] shadow-lg shadow-[#0067A1]/30 hover:shadow-xl hover:-translate-y-0.5'
                      : 'bg-gray-300'
                    }
                  `}
                >
                  {loading ? (
                    <>
                      <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <FaShieldAlt className="w-3.5 h-3.5" />
                      <span>Verify & Continue</span>
                    </>
                  )}
                </button>
              </form>

              {/* Resend */}
              <div className="flex flex-col items-center gap-1.5 mt-5">
                <span className="text-xs text-gray-400">Didn&apos;t receive the code?</span>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={!canResend || loading}
                  className={`text-sm font-semibold px-4 py-1.5 rounded-lg transition-all ${
                    canResend
                      ? 'text-[#0067A1] bg-[#0067A1]/5 hover:bg-[#0067A1]/10 cursor-pointer'
                      : 'text-gray-400 cursor-default'
                  }`}
                >
                  {canResend ? 'Resend Code' : (
                    <span>Resend in <strong className="text-[#0067A1]">{resendTimer}s</strong></span>
                  )}
                </button>
              </div>

              <p className="mt-4 text-center text-[11px] text-gray-400 flex items-center justify-center gap-1.5">
                <FaLock className="w-3 h-3 text-gray-400 shrink-0" />
                <span>Protected with end-to-end encryption</span>
              </p>
            </>
          )}

          {/* ========== STEP 3: SUCCESS ========== */}
          {step === 'success' && (
            <div className="text-center py-8">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-emerald-600 shadow-lg shadow-emerald-200 mb-4 animate-bounce">
                <FaCheckCircle className="w-7 h-7 text-white" />
              </div>
              <h2 className="text-xl font-bold text-gray-900 mb-2">
                ✓ Verified!
              </h2>
              <p className="text-sm text-emerald-600 font-medium animate-pulse">
                Redirecting you now...
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LoginModal;
