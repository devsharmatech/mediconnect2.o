"use client";

import { useState, useEffect, useRef } from "react";
import {
  FaTimes,
  FaUser,
  FaEnvelope,
  FaPhone,
  FaMapMarkerAlt,
  FaCalendar,
  FaHeart,
  FaVenusMars,
  FaCamera,
  FaEdit,
} from "react-icons/fa";

const EditProfileModal = ({ isOpen, onClose, userData, onSave }) => {
  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    phone_number: "",
    gender: "",
    blood_group: "",
    date_of_birth: "",
    address: "",
  });

  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [imageError, setImageError] = useState(false);
  const fileInputRef = useRef(null);

  const cleanAvatarUrl = (url) => {
    if (!url) return null;
    const s = String(url).replace(/^'+|'+$/g, "").replace(/::text$/i, "").trim();
    return (s && !s.includes("::text") && s.startsWith("http")) ? s : null;
  };

  // Initialize form data when modal opens — normalize all fields
  useEffect(() => {
    setImageError(false);
    if (isOpen && userData) {
      const details = userData.user?.details || {};
      const rawDob =
        details.date_of_birth ||
        userData.date_of_birth ||
        userData.user?.date_of_birth ||
        "";

      // Normalize DOB to YYYY-MM-DD (HTML date input requirement)
      let normalizedDob = "";
      if (rawDob) {
        try {
          const d = new Date(rawDob);
          if (!isNaN(d.getTime())) {
            // Format as YYYY-MM-DD
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, "0");
            const dd = String(d.getDate()).padStart(2, "0");
            normalizedDob = `${yyyy}-${mm}-${dd}`;
          }
        } catch {
          normalizedDob = rawDob;
        }
      }

      const rawPhone =
        userData.user?.phone_number ||
        userData.phone_number ||
        details.phone_number ||
        "";
      const cleanPhone = String(rawPhone).startsWith("ANONYMIZED_") ? "" : rawPhone;

      setFormData({
        full_name:
          details.full_name ||
          userData.full_name ||
          userData.user?.full_name ||
          "",
        email:
          details.email ||
          userData.email ||
          userData.user?.email ||
          "",
        phone_number: cleanPhone,
        gender:
          details.gender ||
          userData.gender ||
          userData.user?.gender ||
          "",
        blood_group:
          details.blood_group ||
          userData.blood_group ||
          "",
        date_of_birth: normalizedDob,
        address:
          details.address ||
          userData.address ||
          "",
      });
      setErrors({});
      setPreviewImage(null);
    }
  }, [isOpen, userData]);

  // Prevent background scrolling when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isOpen]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
    // Clear error for this field when user starts typing
    if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: "",
      }));
    }
  };

  const handleImageClick = () => {
    fileInputRef.current.click();
  };

  const MAX_FILE_SIZE_MB = 15;
  const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        setErrors((prev) => ({
          ...prev,
          profile_picture: `Image size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds ${MAX_FILE_SIZE_MB}MB limit. Please choose a smaller photo.`,
        }));
        return;
      }
      setErrors((prev) => ({ ...prev, profile_picture: "" }));
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewImage(reader.result);
        setFormData((prev) => ({
          ...prev,
          profile_picture_file: file,
          profile_picture_preview: reader.result,
        }));
      };
      reader.readAsDataURL(file);
    }
  };

  const validateForm = () => {
    const newErrors = {};

    const cleanName = formData.full_name ? formData.full_name.trim() : "";
    if (!cleanName || cleanName.length < 2) {
      newErrors.full_name = "Full name must be at least 2 characters long";
    } else if (!/^[a-zA-Z\s.'-]+$/.test(cleanName)) {
      newErrors.full_name = "Full name should only contain letters and spaces";
    }

    const cleanEmail = formData.email ? formData.email.trim() : "";
    if (!cleanEmail) {
      newErrors.email = "Email is required";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      newErrors.email = "Invalid email format";
    }

    if (!formData.gender) {
      newErrors.gender = "Gender is required";
    }

    if (!formData.date_of_birth) {
      newErrors.date_of_birth = "Date of birth is required";
    } else {
      const selected = new Date(formData.date_of_birth);
      const today = new Date();
      if (selected > today) {
        newErrors.date_of_birth = "Date of birth cannot be in the future";
      }
    }

    const cleanAddress = formData.address ? formData.address.trim() : "";
    if (!cleanAddress || cleanAddress.length < 5) {
      newErrors.address = "Address must be at least 5 characters long";
    } else if (!/[a-zA-Z]/.test(cleanAddress)) {
      newErrors.address = "Please enter a valid residential address";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsSaving(true);
    try {
      await onSave?.(formData);
      onClose();
    } catch (error) {
      console.error("Failed to save profile:", error);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="flex h-full sm:items-center sm:justify-center p-0 sm:p-4 overflow-hidden">
        <div
          className="relative flex flex-col w-full h-full sm:h-auto sm:max-w-2xl bg-white rounded-none sm:rounded-2xl shadow-2xl overflow-hidden border-0 sm:border border-slate-200 sm:max-h-[90vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="shrink-0 flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 bg-[#0067A1]">
            <h2 className="text-base sm:text-lg font-semibold text-white flex items-center gap-2">
              <FaUser className="text-white/80" /> Edit Profile
            </h2>
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-white/10 rounded-lg transition-colors duration-200 text-white/80 hover:text-white"
            >
              <FaTimes className="h-5 w-5" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 bg-[#F8FAFC]">

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
              {/* Profile Picture Upload Placeholder */}
              <div className="flex flex-col items-center justify-center mb-6">
                <div
                  className="relative group cursor-pointer"
                  onClick={handleImageClick}
                >
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    accept="image/*"
                    className="hidden"
                  />
                  <div className="w-20 h-20 rounded-full bg-white border-2 border-slate-200 shadow-xs overflow-hidden flex items-center justify-center relative">
                    {previewImage ? (
                      <img src={previewImage} alt="Preview" className="w-full h-full object-cover" />
                    ) : cleanAvatarUrl(userData?.user?.profile_picture) && !imageError ? (
                      <img
                        src={cleanAvatarUrl(userData.user.profile_picture)}
                        alt="Profile"
                        className="w-full h-full object-cover"
                        onError={() => setImageError(true)}
                      />
                    ) : (
                      <span className="text-2xl font-bold text-[#0067A1]">{formData.full_name?.charAt(0) || "U"}</span>
                    )}
                  </div>
                  <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <FaCamera className="text-white w-5 h-5" />
                  </div>
                  <div className="absolute bottom-0 right-0 bg-[#0067A1] text-white p-1 rounded-full border-2 border-white shadow-xs">
                    <FaEdit className="w-2.5 h-2.5" />
                  </div>
                </div>
                {errors.profile_picture && (
                  <p className="text-xs text-red-500 text-center mt-2">{errors.profile_picture}</p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Full Name */}
                <div className="md:col-span-2">
                  <FormField
                    icon={FaUser}
                    label="Full Name"
                    name="full_name"
                    type="text"
                    value={formData.full_name}
                    onChange={handleChange}
                    error={errors.full_name}
                    placeholder="Enter your full name"
                  />
                </div>

                {/* Email */}
                <FormField
                  icon={FaEnvelope}
                  label="Email Address"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  error={errors.email}
                  placeholder="Enter your email"
                />

                {/* Phone Number (Verified Account Identifier) */}
                <div className="space-y-1.5">
                  <FormField
                    icon={FaPhone}
                    label="Phone Number (Verified)"
                    name="phone_number"
                    type="tel"
                    value={formData.phone_number}
                    onChange={handleChange}
                    disabled
                    placeholder="Phone number"
                  />
                  <p className="text-[11px] text-slate-400 -mt-0.5">Primary login number is verified. To update your number, contact support.</p>
                </div>

                {/* Gender */}
                <div className="space-y-1.5">
                  <label className="flex items-center text-xs font-semibold text-slate-600 uppercase tracking-wider">
                    <FaVenusMars className="h-3.5 w-3.5 mr-1.5 text-[#0067A1]" />
                    Gender
                  </label>
                  <div className="relative">
                    <select
                      name="gender"
                      value={formData.gender}
                      onChange={handleChange}
                      className={`w-full px-3.5 py-2.5 text-sm border ${errors.gender ? "border-red-300 bg-red-50" : "border-slate-300 bg-white"
                        } rounded-[5px] focus:ring-2 focus:ring-[#0067A1] focus:border-transparent outline-none transition-all duration-200 appearance-none text-slate-800`}
                    >
                      <option value="">Select gender</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                    <div className="absolute inset-y-0 right-0 flex items-center px-3.5 pointer-events-none text-slate-400">
                      <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20"><path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" fillRule="evenodd"></path></svg>
                    </div>
                  </div>
                  {errors.gender && (
                    <p className="text-xs text-red-500 ml-0.5">{errors.gender}</p>
                  )}
                </div>

                {/* Blood Group (Optional) */}
                <div className="space-y-1.5">
                  <label className="flex items-center text-xs font-semibold text-slate-600 uppercase tracking-wider">
                    <FaHeart className="h-3.5 w-3.5 mr-1.5 text-rose-500" />
                    Blood Group <span className="text-slate-400 font-normal lowercase ml-1">(optional)</span>
                  </label>
                  <div className="relative">
                    <select
                      name="blood_group"
                      value={formData.blood_group}
                      onChange={handleChange}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-[5px] focus:ring-2 focus:ring-[#0067A1] focus:border-transparent outline-none transition-all duration-200 bg-white appearance-none text-slate-800"
                    >
                      <option value="">Select Group (Optional)</option>
                      <option value="A+">A+</option>
                      <option value="A-">A-</option>
                      <option value="B+">B+</option>
                      <option value="B-">B-</option>
                      <option value="AB+">AB+</option>
                      <option value="AB-">AB-</option>
                      <option value="O+">O+</option>
                      <option value="O-">O-</option>
                    </select>
                    <div className="absolute inset-y-0 right-0 flex items-center px-3.5 pointer-events-none text-slate-400">
                      <svg className="w-4 h-4 fill-current" viewBox="0 0 20 20"><path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" fillRule="evenodd"></path></svg>
                    </div>
                  </div>
                </div>

                {/* Date of Birth */}
                <FormField
                  icon={FaCalendar}
                  label="Date of Birth"
                  name="date_of_birth"
                  type="date"
                  value={formData.date_of_birth}
                  onChange={handleChange}
                  error={errors.date_of_birth}
                  max={new Date().toISOString().split("T")[0]}
                />

                {/* Address */}
                <div className="md:col-span-2 space-y-1.5">
                  <label className="flex items-center text-xs font-semibold text-slate-600 uppercase tracking-wider">
                    <FaMapMarkerAlt className="h-3.5 w-3.5 mr-1.5 text-[#0067A1]" />
                    Address
                  </label>
                  <textarea
                    name="address"
                    value={formData.address}
                    onChange={handleChange}
                    rows={2}
                    className={`w-full px-3.5 py-2.5 text-sm border ${errors.address ? "border-red-300 bg-red-50" : "border-slate-300 bg-white"
                      } rounded-[5px] focus:ring-2 focus:ring-[#0067A1] focus:border-transparent outline-none transition-all duration-200 resize-none text-slate-800`}
                    placeholder="Enter your address"
                  />
                  {errors.address && (
                    <p className="text-xs text-red-500 ml-0.5">{errors.address}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="shrink-0 flex items-center justify-end gap-2 sm:gap-3 px-4 py-3 sm:px-6 sm:py-4 border-t border-slate-200 bg-white z-10 relative pb-safe">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-none justify-center text-center px-4 sm:px-5 py-2.5 sm:py-2 text-sm border border-slate-300 text-slate-700 font-medium rounded-lg sm:rounded-[5px] hover:bg-slate-50 transition-all duration-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="flex-1 sm:flex-none justify-center px-5 sm:px-6 py-2.5 sm:py-2 text-sm bg-[#0067A1] text-white font-medium rounded-lg sm:rounded-[5px] hover:bg-[#004F7C] transition-all duration-200 disabled:opacity-70 disabled:cursor-not-allowed flex items-center shadow-xs cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Saving...
                  </>
                ) : "Save"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// Helper component for form fields
const FormField = ({
  icon: Icon,
  label,
  name,
  type,
  value,
  onChange,
  error,
  disabled,
  placeholder,
  max,
}) => (
  <div className="space-y-1.5">
    <label className="flex items-center text-xs font-semibold text-slate-600 uppercase tracking-wider">
      <Icon className="h-3.5 w-3.5 mr-1.5 text-[#0067A1]" />
      {label}
    </label>
    <input
      type={type}
      name={name}
      value={value}
      onChange={onChange}
      disabled={disabled}
      placeholder={placeholder}
      max={max}
      className={`w-full px-3.5 py-2.5 text-sm border ${error ? "border-red-300 bg-red-50" : "border-slate-300 bg-white"
        } rounded-[5px] focus:ring-2 focus:ring-[#0067A1] focus:border-transparent outline-none transition-all duration-200 text-slate-800 ${disabled ? "bg-slate-100 text-slate-400 cursor-not-allowed border-dashed" : ""
        }`}
    />
    {error && <p className="text-xs text-red-500 ml-0.5">{error}</p>}
  </div>
);

export default EditProfileModal;
