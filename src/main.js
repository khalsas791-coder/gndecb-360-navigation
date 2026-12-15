import './style.css';
import './landing.css';
import {
  ALL_SECTIONS,
  getViewpoint,
  getSectionViewpoints,
  getSectionForScene,
  getConnectedSceneId,
  searchViewpoints
} from './data/navigationRegistry.js';
import { runFullDiagnostic } from './utils/validator.js';

// ============================================================================
// BOOKING & EMAIL CONFIGURATION
// ============================================================================
const BOOKING_TARGET_EMAIL = 'khalsas791@gmail.com';
const WEB3FORMS_ACCESS_KEY = (import.meta.env.VITE_WEB3FORMS_KEY || '').trim();

// ============================================================================
// GLOBAL APPLICATION STATE
// ============================================================================
let currentSection = 'hostel'; // 'campus' | 'hostel'
let currentSceneId = 'campus_2nd_gate';
let lastVisitedHostelScene = 'campus_2nd_gate';
let lastVisitedCampusScene = 'campus_main_gate';

let isAutoRotating = false;
let isLoadingTexture = false;

// Lazy-loaded Three.js & LRU Texture Cache (prevents heavy initial load & mobile OOM)
let THREE = null;
let threeModulePromise = null;
let threeViewerPromise = null;
let animationFrameId = null;
let isTourActive = false;
let dirtyRenderFrames = 6;
let warmupScheduled = false;

const MAX_CACHED_TEXTURES = 12;
const textureCache = new Map();
const pendingTextureLoads = new Map();
let loaderTimeout = null;
let activeLoadToken = 0;

// Three.js Core Variables
let scene, camera, renderer, sphereMesh, panoramaMaterial;
let isUserInteracting = false;
let zoomHudTimer = null;

function loadThreeModule() {
  if (THREE) return Promise.resolve(THREE);
  if (!threeModulePromise) {
    threeModulePromise = import('three').then((mod) => {
      THREE = mod;
      return mod;
    });
  }
  return threeModulePromise;
}

/**
 * Compute full zoom-out vertical FOV across all devices.
 * On mobile viewports (width <= 768 or portrait), uses 124° full zoom-out framing.
 */
export function getSystemZoomOutFov() {
  if (typeof window === 'undefined') return 100;
  if (window.innerWidth <= 768 || window.innerHeight > window.innerWidth) {
    return 124;
  }
  return 100;
}

export function getMaxZoomOutFov() {
  if (typeof window === 'undefined') return 114;
  return window.innerWidth <= 768 || window.innerHeight > window.innerWidth ? 124 : 114;
}

const MIN_ZOOM_IN_FOV = 28;

let onPointerDownMouseX = 0, onPointerDownMouseY = 0;
let lon = 180, onPointerDownLon = 180;
let lat = 0, onPointerDownLat = 0;
let targetLon = 180, targetLat = 0;
let fov = getSystemZoomOutFov(), targetFov = getSystemZoomOutFov();

// Touch, Multi-Touch Pinch-to-Zoom & Inertia/Momentum Tracking (Google Maps Style)
const activePointers = new Map();
let lastPointerX = 0, lastPointerY = 0;
let lastPointerTime = 0;
let velocityLon = 0, velocityLat = 0;
let initialPinchDistance = null;
let pinchStartFov = getSystemZoomOutFov();

// Run initial system diagnostic
runFullDiagnostic();

// ============================================================================
// APP INITIALIZATION & DOM TEMPLATE
// ============================================================================
function initApp() {
  const appContainer = document.getElementById('app');
  if (!appContainer) return;

  appContainer.innerHTML = `
    
    <!-- ====================================================================== -->
    <!-- 1. STARTING COLLEGE HOMEPAGE & PORTAL                                 -->
    <!-- ====================================================================== -->
    <div id="landing-portal" class="landing-portal">
      <!-- Institutional Top Sticky Navbar -->
      <header class="landing-nav">
        <div class="nav-container">
          <a href="#hero" class="nav-brand" title="Guru Nanak Dev Engineering College, Bidar">
            <div class="nav-logo-box">
              <img src="/gndec_logo_web.png" alt="GNDEC Bidar Emblem" class="nav-logo-img" />
            </div>
            <div class="nav-brand-text">
              <span class="nav-college-title">GURU NANAK DEV ENGINEERING COLLEGE</span>
              <span class="nav-college-sub">BIDAR, KARNATAKA • ESTD. 1980 • NAAC 'A+' GRADE</span>
            </div>
          </a>

          <ul class="nav-links" id="nav-links-menu">
            <li class="nav-link-item"><a href="#hero">Home</a></li>
            <li class="nav-link-item"><a href="#about-college">About College</a></li>
            <li class="nav-link-item"><a href="#about-project">About Project</a></li>
            <li class="nav-link-item"><a href="#campus-highlights">Highlights</a></li>
            <li class="nav-link-item"><a href="#department-hod">Department & HOD</a></li>
            <li class="nav-link-item nav-link-mobile-cta">
              <button id="btn-nav-mobile-menu-start" class="btn-nav-start" style="width:100%; justify-content:center;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>
                <span>START 360° NAVIGATION</span>
              </button>
            </li>
          </ul>

          <div class="nav-actions">
            <button id="btn-nav-start-tour" class="btn-nav-start desktop-only-start" title="Launch 360° Smart Campus Navigation">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>
              <span>START NAVIGATION</span>
            </button>
            <button id="btn-nav-mobile-pill" class="btn-nav-mobile-pill" title="Start 360 Navigation">
              <span>360°</span>
            </button>
            <button id="btn-nav-mobile-toggle" class="btn-nav-mobile-toggle" aria-label="Toggle Navigation Menu">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
            </button>
          </div>
        </div>
      </header>

      <!-- 1. HERO SECTION -->
      <section class="landing-hero" id="hero">
        <div class="hero-glow-orb"></div>
        <div class="hero-content">
          <!-- Accreditation Tag -->
          <div class="hero-accred-badge">
            <span class="star-icon">⭐</span>
            <span>APPROVED BY AICTE NEW DELHI • AFFILIATED TO VTU BELAGAVI • NAAC 'A+' GRADE • ESTD. 1980</span>
          </div>

          <!-- Official College Logo Crest -->
          <div class="hero-crest-wrapper">
            <img src="/gndec_logo_web.png" alt="Official GNDEC Bidar Crest" class="hero-crest-img" />
          </div>

          <!-- Full College Name -->
          <h1 class="hero-college-name">GURU NANAK DEV ENGINEERING COLLEGE, BIDAR</h1>
          
          <!-- Department Presenter Tag -->
          <div class="hero-dept-tag">DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING (AI&ML)</div>

          <!-- Project Title & Tagline -->
          <div class="hero-project-box">
            <h2 class="hero-project-title">360° SMART CAMPUS NAVIGATION</h2>
            <p class="hero-tagline">"Explore Your Campus Through an Immersive 360° Experience."</p>
          </div>

          <!-- Short Introduction -->
          <p class="hero-college-intro">
            Established in 1980 under the visionary leadership of the Sri Nanak Jhira Saheb Foundation, Guru Nanak Dev Engineering College (GNDEC), Bidar is a premier center of technical education in Karnataka. Set across a lush green campus, GNDEC empowers aspiring engineers with cutting-edge laboratories, industry-ready technical education, innovation mentorship, and holistic student growth.
          </p>

          <!-- Primary Actions Hub -->
          <div class="hero-cta-hub">
            <button id="btn-hero-start-nav" class="btn-hero-primary" title="Launch Full 360° Interactive Campus Navigation">
              <span class="btn-hero-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><path d="M16.2 7.8l-2 6.3-6.4 2 2-6.3z"/></svg>
              </span>
              <span>START NAVIGATION</span>
              <span class="btn-hero-badge">Interactive 360° VR</span>
            </button>

            <div class="hero-quick-jumps">
              <button class="btn-quick-jump" data-scene="campus_2nd_gate" data-section="campus">
                <span>🏛️ Explore Academic Campus</span>
              </button>
              <button class="btn-quick-jump" data-scene="campus_2nd_gate" data-section="hostel">
                <span>🏠 Explore Student Hostels</span>
              </button>
              <button class="btn-quick-jump" data-scene="mb_3f_cse_aiml_hod" data-section="hostel">
                <span>💻 CSE (AI&ML) Department & HOD</span>
              </button>
            </div>
          </div>

          <!-- Key Metrics Strip -->
          <div class="hero-stats-strip">
            <div class="hero-stat-card">
              <span class="stat-number gold">1980</span>
              <span class="stat-label">40+ Years Legacy</span>
            </div>
            <div class="hero-stat-card">
              <span class="stat-number cyan">NAAC A+</span>
              <span class="stat-label">Grade Accreditation</span>
            </div>
            <div class="hero-stat-card">
              <span class="stat-number">30+</span>
              <span class="stat-label">HD 360° Panoramas</span>
            </div>
            <div class="hero-stat-card">
              <span class="stat-number cyan">100% VR</span>
              <span class="stat-label">Street-View Walkthrough</span>
            </div>
          </div>
        </div>
      </section>

      <!-- 2. ABOUT SECTION (COLLEGE & PROJECT) -->
      <section class="section-about" id="about-college">
        <div class="section-header">
          <span class="section-pill-tag">Institutional Heritage & Innovation</span>
          <h2 class="section-title">About Our College & Project</h2>
          <p class="section-subtitle">
            Discover the legacy of GNDEC Bidar and how our cutting-edge 360° virtual navigation platform empowers students, visitors, and alumni to explore the entire campus virtually.
          </p>
        </div>

        <div class="about-grid">
          <!-- About Our College Card -->
          <div class="about-card" id="about-college-card">
            <div class="about-badge">
              <span>🏛️ Engineering Education Excellence</span>
            </div>
            <h3 class="about-card-title">About Our College</h3>
            <div class="about-card-sub">GURU NANAK DEV ENGINEERING COLLEGE, BIDAR</div>
            <p class="about-text">
              Guru Nanak Dev Engineering College, Bidar was founded in August 1980 by the Prabandhak Committee, Gurudwara Sri Nanak Jhira Saheb under the visionary leadership of founder Sardar Joga Singh Ji. For over four decades, the institution has stood at the forefront of technical learning, producing skilled engineers and innovators globally.
            </p>
            <p class="about-text">
              Permanently affiliated to Visvesvaraya Technological University (VTU), Belagavi, approved by AICTE New Delhi, and accredited by NAAC with a prestigious 'A+' Grade, GNDEC fosters academic rigor, hands-on experiential education, student research, and value-based personal development.
            </p>
            <div class="about-pillars">
              <div class="pillar-item">
                <div class="pillar-icon">🎓</div>
                <div class="pillar-title">VTU Affiliation & AICTE</div>
                <div class="pillar-desc">Comprehensive undergraduate & postgraduate curricula aligned with modern industry benchmarks.</div>
              </div>
              <div class="pillar-item">
                <div class="pillar-icon">🔬</div>
                <div class="pillar-title">Advanced Laboratories</div>
                <div class="pillar-desc">Specialized AI/ML computing clusters, robotics labs, CAD suites, and modern workshops.</div>
              </div>
              <div class="pillar-item">
                <div class="pillar-icon">🚀</div>
                <div class="pillar-title">Innovation & Research</div>
                <div class="pillar-desc">Student project incubation, technical hackathons, research symposiums, and patent support.</div>
              </div>
              <div class="pillar-item">
                <div class="pillar-icon">🌿</div>
                <div class="pillar-title">Holistic Student Growth</div>
                <div class="pillar-desc">Lush 25+ acre green campus, modern hostels, central library, and multi-sport complexes.</div>
              </div>
            </div>
          </div>

          <!-- About Our Project Card -->
          <div class="about-card" id="about-project">
            <div class="about-badge">
              <span>🌐 Immersive Digital Twin</span>
            </div>
            <h3 class="about-card-title">About Our Project</h3>
            <div class="about-card-sub">360° SMART CAMPUS NAVIGATION PLATFORM</div>
            <p class="about-text">
              The 360° Smart Campus Navigation platform is an institutional digital twin engineered to help students, parents, incoming freshmen, visiting dignitaries, and alumni explore Guru Nanak Dev Engineering College and student hostels through interactive, photorealistic panoramic views.
            </p>
            <p class="about-text">
              Eliminating geographic barriers, our platform provides street-view style directional walking, room-by-room inspection, floor elevator directories, and real-time orientation to ensure seamless virtual navigation across both academic blocks and residential facilities.
            </p>
            <div class="about-pillars">
              <div class="pillar-item">
                <div class="pillar-icon">🔄</div>
                <div class="pillar-title">360° Panoramic Panoramas</div>
                <div class="pillar-desc">High-definition equirectangular photography capturing every key academic and hostel viewpoint.</div>
              </div>
              <div class="pillar-item">
                <div class="pillar-icon">🧭</div>
                <div class="pillar-title">Street-View Walking</div>
                <div class="pillar-desc">Directional hotspots, glowing arrows, and intuitive D-Pad controls for realistic spatial exploration.</div>
              </div>
              <div class="pillar-item">
                <div class="pillar-icon">🏢</div>
                <div class="pillar-title">Dual Campus & Hostel Modes</div>
                <div class="pillar-desc">Dedicated navigation tracks for academic blocks, departments, labs, hostel rooms, mess, and gym.</div>
              </div>
              <div class="pillar-item">
                <div class="pillar-icon">📱</div>
                <div class="pillar-title">Universal Device Access</div>
                <div class="pillar-desc">Zero app installation required; runs natively on mobile smartphones, tablets, and desktop browsers.</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 3. CAMPUS HIGHLIGHTS SHOWCASE -->
      <section class="section-highlights" id="campus-highlights">
        <div class="section-header">
          <span class="section-pill-tag">Interactive Destinations</span>
          <h2 class="section-title">Explore Key Campus Highlights</h2>
          <p class="section-subtitle">
            Jump directly into any academic landmark or residential facility in high-definition 360° virtual reality.
          </p>
        </div>

        <div class="highlights-grid">
          <div class="highlight-card">
            <div class="highlight-icon-box">🏛️</div>
            <h4 class="highlight-card-title">Academic Main Block</h4>
            <p class="highlight-card-desc">Experience the multi-level institutional atrium, administrative offices, dean chambers, and lecture halls.</p>
            <button class="btn-card-launch" data-scene="campus_2nd_gate" data-section="campus">
              <span>Explore Main Block</span>
              <span>→</span>
            </button>
          </div>

          <div class="highlight-card">
            <div class="highlight-icon-box">💻</div>
            <h4 class="highlight-card-title">CSE (AI&ML) Department</h4>
            <p class="highlight-card-desc">Visit the specialized AI&ML computational laboratories, department faculty rooms, and HOD Office.</p>
            <button class="btn-card-launch" data-scene="mb_3f_cse_aiml_hod" data-section="hostel">
              <span>Explore CSE(AI&ML)</span>
              <span>→</span>
            </button>
          </div>

          <div class="highlight-card">
            <div class="highlight-icon-box">📚</div>
            <h4 class="highlight-card-title">Central Multi-Level Library</h4>
            <p class="highlight-card-desc">Browse through 1st and 2nd floor library reading halls, digital repository portals, and reference sections.</p>
            <button class="btn-card-launch" data-scene="first_floor_library" data-section="hostel">
              <span>Explore Library</span>
              <span>→</span>
            </button>
          </div>

          <div class="highlight-card">
            <div class="highlight-icon-box">🎭</div>
            <h4 class="highlight-card-title">University Auditorium</h4>
            <p class="highlight-card-desc">Tour the grand university auditorium hosting national symposiums, technical summits, and cultural fests.</p>
            <button class="btn-card-launch" data-scene="campus_auditorium" data-section="campus">
              <span>Explore Auditorium</span>
              <span>→</span>
            </button>
          </div>

          <div class="highlight-card">
            <div class="highlight-icon-box">🏠</div>
            <h4 class="highlight-card-title">Student Hostels & Mess</h4>
            <p class="highlight-card-desc">Walk through the reception lobby, dining hall, indoor gymnasiums, and student residential corridors.</p>
            <button class="btn-card-launch" data-scene="lobby_hub" data-section="hostel">
              <span>Explore Hostels</span>
              <span>→</span>
            </button>
          </div>

          <div class="highlight-card">
            <div class="highlight-icon-box">🛕</div>
            <h4 class="highlight-card-title">Gurudwara Sahib</h4>
            <p class="highlight-card-desc">Experience the serene spiritual sanctum and prayer hall located on the 5th floor of the campus complex.</p>
            <button class="btn-card-launch" data-scene="f5_gurudwara" data-section="hostel">
              <span>Explore Gurudwara</span>
              <span>→</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 4. DEPARTMENT AND HOD SECTION -->
      <section class="section-department" id="department-hod">
        <div class="section-header">
          <span class="section-pill-tag">Academic Department & Leadership</span>
          <h2 class="section-title">Department & Faculty Leadership</h2>
          <p class="section-subtitle">
            Center for Advanced Computing, Artificial Intelligence & Machine Learning at Guru Nanak Dev Engineering College, Bidar.
          </p>
        </div>

        <div class="department-banner">
          <!-- Department Information -->
          <div class="dept-info">
            <div class="dept-pill">
              <span>⚡ Academic Innovation Hub</span>
            </div>
            <h3 class="dept-title">DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING (AI&ML)</h3>
            <div class="dept-subtitle">Guru Nanak Dev Engineering College, Bidar</div>
            <p class="dept-desc">
              The Department of Computer Science and Engineering (Artificial Intelligence and Machine Learning) is dedicated to preparing future-ready engineers capable of driving next-generation computational breakthroughs. Our curriculum integrates theoretical foundations with intensive practical application in machine learning algorithms, deep learning neural networks, computer vision, natural language processing, and autonomous intelligent systems.
            </p>
            <div class="dept-bullets">
              <div class="dept-bullet-item">
                <span class="bullet-dot"></span>
                <span>GPU-Accelerated AI Laboratories</span>
              </div>
              <div class="dept-bullet-item">
                <span class="bullet-dot"></span>
                <span>Industry-Aligned Machine Learning Projects</span>
              </div>
              <div class="dept-bullet-item">
                <span class="bullet-dot"></span>
                <span>Student Research & Patent Incubation</span>
              </div>
              <div class="dept-bullet-item">
                <span class="bullet-dot"></span>
                <span>Active Global Alumni Mentorship Network</span>
              </div>
            </div>
          </div>

          <!-- Professional Faculty Profile Card for HOD -->
          <div class="faculty-profile-card">
            <div class="faculty-card-header-badge">Leadership</div>
            
            <!-- Faculty Avatar / Monogram Crest -->
            <div class="faculty-avatar-wrap">
              <div class="faculty-avatar-inner">
                <span class="faculty-avatar-icon">👨‍🏫</span>
                <span class="faculty-monogram">PR</span>
              </div>
            </div>

            <span class="faculty-designation-pill">Head of Department</span>
            <h3 class="faculty-name">Mr. Praveen Reddy</h3>
            <p class="faculty-role-title">Department of Computer Science and Engineering (AI&ML)</p>
            <p class="faculty-institution">Guru Nanak Dev Engineering College, Bidar</p>

            <!-- Additional Responsibility Badge -->
            <div class="faculty-responsibility-box">
              <span class="resp-icon">⭐</span>
              <div class="resp-text">
                <span class="resp-label">Additional Responsibility</span>
                <strong class="resp-title">Head of Alumni</strong>
              </div>
            </div>

            <p class="faculty-bio">
              Guiding the Department of CSE (AI&ML) towards academic rigor, technical research, and cutting-edge innovations in artificial intelligence, while fostering lifelong global connections through the GNDEC Alumni Association.
            </p>

            <button class="btn-faculty-tour" data-scene="mb_3f_cse_aiml_hod" data-section="hostel" title="Directly View HOD Office in 360°">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>
              <span>Take 360° Tour of HOD Office & AI Lab</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 5. INSTITUTIONAL FOOTER -->
      <footer class="landing-footer">
        <div class="footer-container">
          <div class="footer-top-grid">
            <!-- Brand Column -->
            <div class="footer-col-brand">
              <div class="footer-brand-header">
                <div class="footer-logo-box">
                  <img src="/gndec_logo_web.png" alt="GNDEC Logo" class="footer-logo-img" />
                </div>
                <div>
                  <div class="footer-brand-title">Guru Nanak Dev Engineering College, Bidar</div>
                  <div class="footer-dept-tag">Department of CSE (AI&ML)</div>
                </div>
              </div>
              <p class="footer-brand-desc">
                Official 360° Smart Campus Navigation Platform. Designed to deliver an immersive, photorealistic virtual exploration of college academic blocks, computing labs, central library, and student hostels.
              </p>
              <div class="footer-credit-badge">
                <span>✨ Designed and Developed by CSE (AI&ML) Department</span>
              </div>
            </div>

            <!-- Quick Links -->
            <div>
              <h4 class="footer-col-title">Quick Navigation</h4>
              <ul class="footer-links-list">
                <li><a href="#hero"><span>›</span> Home Portal</a></li>
                <li><a href="#about-college"><span>›</span> About Our College</a></li>
                <li><a href="#about-project"><span>›</span> About 360° Project</a></li>
                <li><a href="#campus-highlights"><span>›</span> Campus Highlights</a></li>
                <li><a href="#department-hod"><span>›</span> Department & HOD</a></li>
              </ul>
            </div>

            <!-- Campus Highlights Links -->
            <div>
              <h4 class="footer-col-title">Virtual 360° Views</h4>
              <ul class="footer-links-list">
                <li><a href="javascript:void(0)" class="footer-scene-link" data-scene="campus_2nd_gate" data-section="campus"><span>›</span> Academic Block</a></li>
                <li><a href="javascript:void(0)" class="footer-scene-link" data-scene="mb_3f_cse_aiml_hod" data-section="hostel"><span>›</span> CSE (AI&ML) Department</a></li>
                <li><a href="javascript:void(0)" class="footer-scene-link" data-scene="first_floor_library" data-section="hostel"><span>›</span> Central Library</a></li>
                <li><a href="javascript:void(0)" class="footer-scene-link" data-scene="lobby_hub" data-section="hostel"><span>›</span> Student Hostel Lobby</a></li>
                <li><a href="javascript:void(0)" class="footer-scene-link" data-scene="f5_gurudwara" data-section="hostel"><span>›</span> Gurudwara Sahib</a></li>
              </ul>
            </div>

            <!-- Institutional Details -->
            <div>
              <h4 class="footer-col-title">Institutional Info</h4>
              <div class="footer-info-item">
                <span class="footer-info-icon">📍</span>
                <span>Guru Nanak Dev Engineering College, Mailoor Road, Bidar, Karnataka - 585403, India</span>
              </div>
              <div class="footer-info-item">
                <span class="footer-info-icon">🏛️</span>
                <span>Affiliated to Visvesvaraya Technological University (VTU), Belagavi</span>
              </div>
              <div class="footer-info-item">
                <span class="footer-info-icon">🎖️</span>
                <span>Approved by AICTE New Delhi • NAAC 'A+' Grade Accredited</span>
              </div>
              <div class="footer-info-item">
                <span class="footer-info-icon">🌐</span>
                <span>Official Portal: gndecb.ac.in</span>
              </div>
            </div>
          </div>

          <div class="footer-bottom">
            <div class="footer-bottom-copy">
              © 2026 <strong>Guru Nanak Dev Engineering College, Bidar</strong>. All rights reserved.
            </div>
            <div class="footer-bottom-credit">
              360° Smart Campus Navigation • Designed and Developed by CSE (AI&ML) Department
            </div>
          </div>
        </div>
      </footer>
    </div>

    <!-- ====================================================================== -->
    <!-- 2. 360° TOUR VIEWER ENGINE (FULL EXISTING VR SYSTEM)                  -->
    <!-- ====================================================================== -->
    <div id="tour-viewer" class="tour-viewer hidden">

    <!-- WebGL Canvas for 360 Panorama -->
    <canvas id="webgl-canvas"></canvas>

    <!-- Top & Bottom Gradient Vignette for UI contrast over bright skies & dark foliage -->
    <div class="tour-vignette" aria-hidden="true"></div>

    <!-- Smooth Loading Curtain & Skeleton -->
    <div id="scene-loader-curtain" class="scene-loader-curtain">
      <div id="loader-curtain-bg" class="loader-curtain-bg"></div>
      <div class="loader-curtain-vignette"></div>
      <div class="loader-curtain-content">
        <div class="loader-spinner-ring"></div>
        <div class="loader-node-label" id="loader-node-label">Loading 360° Scene...</div>
        <div class="loader-node-sub" id="loader-node-sub">HD Panorama</div>
      </div>
    </div>

    <!-- Texture Loading Spinner -->
    <div id="loader-overlay" class="loader-overlay">
      <div class="spinner"></div>
      <span id="loader-text" style="font-size:0.85rem; font-weight:600; color:var(--text-main);">Loading 360° Scene...</span>
    </div>

    <!-- "Panorama Not Added Yet" Overlay for Pending Views -->
    <div id="panorama-pending-overlay" class="panorama-pending-overlay">
      <div class="pending-card">
        <div class="pending-badge">
          <span>🏛️ GNDECB Campus 360°</span>
        </div>
        <h2 id="pending-title">College Main Gate</h2>
        <p id="pending-subtitle" class="pending-subtitle">Primary Institutional Entrance & Security Portal</p>
        
        <div class="pending-info-box">
          <p><strong>ℹ️ Panorama Status:</strong> 360° Equirectangular photography for this location is in progress.</p>
          <p>To view this location once captured, place your panorama asset at:</p>
          <code id="pending-path">public/panoramas/campus/main-gate/main-gate-01.jpeg</code>
        </div>

        <div class="pending-actions">
          <button id="btn-pending-explore-hostel" class="btn-primary" style="background:var(--primary-gradient);">
            <span>🏠 Explore Hostel 360° (Full VR Ready)</span>
          </button>
          <button id="btn-pending-all-campus" class="btn-search">
            <span>🏛️ Browse Campus Locations</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Street View Hotspots Overlay Container -->
    <div id="hotspots-overlay" class="hotspot-container"></div>

    <!-- UI Overlay Controls -->
    <div class="ui-overlay">
      <!-- Top Header Navbar -->
      <header class="header-nav">
        <!-- Google Maps Mobile Back + Search Capsule (visible on mobile only) -->
        <button id="mobile-btn-back" class="mobile-capsule-back" type="button" title="Return to College Portal Homepage" aria-label="Back to College Portal">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>

        <div class="header-search-capsule" id="header-search-capsule" role="button" tabindex="0" title="Tap to search any campus facility">
          <div class="capsule-icon">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          </div>
          <div class="capsule-text">
            <span class="capsule-title" id="mobile-scene-title">Campus 2nd Gate</span>
            <span class="capsule-sub" id="mobile-scene-sub">Search 135+ views...</span>
          </div>
        </div>

        <div class="brand-section" id="btn-brand-home" title="GNDECB Virtual Tour Home">
          <div class="brand-logo" style="background:#ffffff; padding:2px;"><img src="/gndec_logo_web.png" alt="GNDEC" style="width:100%; height:100%; object-fit:contain; border-radius:inherit;" /></div>
          <div class="brand-text">
            <h1 id="app-main-title">GNDECB 360° TOUR</h1>
            <p>
              <span class="live-dot"></span>
              <span id="scene-title-header">Campus 2nd Gate</span>
            </p>
            <div class="breadcrumb-trail" id="breadcrumb-trail">
              <span>Hostel</span>
              <span class="breadcrumb-sep">&gt;</span>
              <span>Gates</span>
              <span class="breadcrumb-sep">&gt;</span>
              <span class="active">Campus 2nd Gate</span>
            </div>
          </div>
        </div>

        <!-- Scene Selector Quick Bar (Section-specific) -->
        <nav class="scene-switcher" id="scene-switcher-nav"></nav>

        <!-- Header Action Controls -->
        <div class="header-actions">
          <!-- Return to College Portal Button -->
          <button id="btn-return-portal" class="btn-portal-return" title="Return to College Portal Homepage">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg>
            <span class="portal-btn-label">College Portal</span>
          </button>

          <button id="btn-search-trigger" class="btn-search" title="Search all locations [Ctrl+K]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <span>Search</span>
            <span class="search-kbd">⌘K</span>
          </button>

          <button id="btn-help" class="icon-btn" title="Navigation Guide & Help">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            <span class="dock-tooltip">Navigation Guide</span>
          </button>

          <button id="btn-book" class="btn-primary">
            <span>Book Visit</span>
          </button>

          <!-- Mobile Quick Places Search Button -->
          <button id="btn-mobile-drawer" class="icon-btn mobile-only-btn" title="Browse All Campus & Hostel Places" aria-label="Browse All Campus & Hostel Places">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>
            <span class="dock-tooltip">All Places</span>
          </button>

          <button id="btn-mobile-more" class="icon-btn mobile-only-btn" title="Search & Guide">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/></svg>
            <span class="dock-tooltip">Menu</span>
          </button>
        </div>
      </header>

      <!-- Google Maps Mobile Horizontal Action Chips (Mobile only) -->
      <div class="mobile-chips-bar" id="mobile-chips-bar" role="toolbar" aria-label="View Controls">
        <button type="button" class="gmap-chip" id="chip-toggle-minimap" title="Toggle 2D Campus Acres Map">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></svg>
          <span>Map • 25+ Acres</span>
        </button>
        <button type="button" class="gmap-chip" id="chip-snapshot" title="Save HD 360° Snapshot">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
          <span>Snap</span>
        </button>
        <button type="button" class="gmap-chip" id="chip-help" title="Navigation Guide">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          <span>Guide</span>
        </button>
        <button type="button" class="gmap-chip book-chip" id="chip-book" title="Book Visit Appointment">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <span>Book Visit</span>
        </button>
      </div>

      <!-- Transient Zoom Level HUD Badge -->
      <div class="zoom-hud-pill" id="zoom-hud-pill" aria-live="polite">1.0× Wide</div>

      <!-- Google Maps Unified Right Floating Controls Rail (Mobile only, zero collision) -->
      <div class="mobile-right-rail" id="mobile-right-rail">
        <button type="button" class="mobile-compass-fab" id="mobile-btn-compass" title="Align to True North & Level Horizon" aria-label="Align to True North">
          <div class="mini-compass-icon" id="mini-compass-dial">
            <div class="mini-compass-needle"></div>
          </div>
        </button>

        <!-- Mobile Zoom In / Zoom Out / Full Zoom Out Pill -->
        <div class="mobile-zoom-controls" id="mobile-zoom-controls" aria-label="Zoom In and Out">
          <button type="button" class="mobile-zoom-btn" id="mobile-btn-zoom-in" title="Zoom In (+)" aria-label="Zoom In">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
          <div class="mobile-zoom-divider"></div>
          <button type="button" class="mobile-zoom-btn" id="mobile-btn-zoom-out" title="Zoom Out (−)" aria-label="Zoom Out">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
          <div class="mobile-zoom-divider"></div>
          <button type="button" class="mobile-zoom-btn reset-fit" id="mobile-btn-zoom-reset" title="Full Zoom Out View" aria-label="Full Zoom Out View">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
          </button>
        </div>
      </div>

      <!-- Google Maps Bottom Place Sheet (Mobile only) -->
      <div class="mobile-place-sheet" id="mobile-place-sheet">
        <div class="place-sheet-handle" id="place-sheet-handle"></div>
        <div class="place-sheet-main">
          <div class="place-sheet-info" id="place-sheet-info" role="button" tabindex="0">
            <div class="place-sheet-title-row">
              <h3 class="place-sheet-title" id="place-sheet-title">Campus 2nd Gate</h3>
              <span class="place-sheet-badge" id="place-sheet-badge">Campus</span>
            </div>
            <p class="place-sheet-sub" id="place-sheet-sub">Secondary Access Gate & Sports Complex Approach</p>
          </div>
          <div class="place-sheet-actions">
            <button type="button" class="sheet-action-pill primary" id="sheet-btn-explore" title="Open All Locations">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>
              <span>Places</span>
            </button>
            <button type="button" class="sheet-action-pill" id="sheet-btn-search" title="Search Campus">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <span>Search</span>
            </button>
            <button type="button" class="sheet-action-pill" id="sheet-btn-fullview" title="Reset to Full Zoom Out & Level View">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
              <span>Full View</span>
            </button>
            <button type="button" class="sheet-action-pill compass-pill" id="sheet-btn-north" title="Reorient to True North">
              <span id="sheet-heading-label">180° S</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Bottom Dock Bar & Controls -->
      <footer class="bottom-dock">
        <!-- Heading Indicator -->
        <div class="compass-widget">
          <div id="compass-dial" class="compass-dial">
            <div class="compass-needle"></div>
          </div>
          <span id="compass-heading">180° S</span>
        </div>

        <!-- Directional D-Pad Navigation Controls (FRONT / BACK / LEFT / RIGHT) -->
        <div class="dpad-container" id="dpad-navigation">
          <div class="dpad-row">
            <button class="dpad-btn" id="dpad-btn-forward" data-dir="forward" title="Walk Forward (Front)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"/></svg>
              <span class="dock-tooltip" id="dpad-tip-forward">Forward</span>
            </button>
          </div>
          <div class="dpad-row">
            <button class="dpad-btn" id="dpad-btn-left" data-dir="left" title="Turn / Move Left">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg>
              <span class="dock-tooltip" id="dpad-tip-left">Left</span>
            </button>
            <div class="dpad-center" id="dpad-center-label">NAV</div>
            <button class="dpad-btn" id="dpad-btn-right" data-dir="right" title="Turn / Move Right">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
              <span class="dock-tooltip" id="dpad-tip-right">Right</span>
            </button>
          </div>
          <div class="dpad-row">
            <button class="dpad-btn" id="dpad-btn-back" data-dir="back" title="Walk Backward (Return)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
              <span class="dock-tooltip" id="dpad-tip-back">Back</span>
            </button>
          </div>
        </div>

        <!-- Main Viewport Controls -->
        <div class="dock-controls">
          <button id="btn-rotate" class="icon-btn" title="Toggle Auto-Rotation">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
            <span class="dock-tooltip">Auto Rotate</span>
          </button>
          
          <div class="dock-divider"></div>

          <button id="btn-zoom-in" class="icon-btn" title="Zoom In">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
            <span class="dock-tooltip">Zoom In</span>
          </button>

          <button id="btn-zoom-out" class="icon-btn" title="Zoom Out">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/></svg>
            <span class="dock-tooltip">Zoom Out</span>
          </button>

          <div class="dock-divider"></div>

          <button id="btn-snapshot" class="icon-btn" title="Take 360 HD Snapshot">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
            <span class="dock-tooltip">Capture HD Snapshot</span>
          </button>

          <button id="btn-fullscreen" class="icon-btn" title="Toggle Fullscreen">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>
            <span class="dock-tooltip">Fullscreen</span>
          </button>
        </div>

        <!-- Interactive 2D Surveyed Campus Map (GNDEC Bidar • 25+ Acres) -->
        <div class="minimap-card" id="minimap-floating-card">
          <div class="minimap-header">
            <div class="minimap-title-wrap">
              <span class="minimap-radar-dot"></span>
              <span id="minimap-section-tag">GNDEC Map</span>
            </div>
            <div class="minimap-header-right">
              <span id="minimap-level">GATE 2</span>
              <button type="button" id="btn-minimap-expand" class="minimap-expand-btn" title="Expand Campus Acres Map" aria-label="Expand Campus Map">⤢</button>
            </div>
          </div>
          <div class="minimap-body">
            <svg class="minimap-svg" viewBox="0 0 100 100" id="minimap-svg-canvas">
              <defs>
                <linearGradient id="campus-acre-fill" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="rgba(16, 185, 129, 0.16)" />
                  <stop offset="55%" stop-color="rgba(6, 182, 212, 0.10)" />
                  <stop offset="100%" stop-color="rgba(16, 185, 129, 0.18)" />
                </linearGradient>
                <linearGradient id="route-blue-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#00f0ff" />
                  <stop offset="50%" stop-color="#2563eb" />
                  <stop offset="100%" stop-color="#38bdf8" />
                </linearGradient>
              </defs>
              <rect x="0" y="0" width="100" height="100" rx="6" fill="rgba(6, 12, 24, 0.92)" />
              <path d="M 0,25 L 100,25 M 0,50 L 100,50 M 0,75 L 100,75 M 25,0 L 25,100 M 50,0 L 50,100 M 75,0 L 75,100" stroke="rgba(255,255,255,0.05)" stroke-width="0.5" stroke-dasharray="1.5,1.5" />

              <!-- Mailoor Road along West Boundary -->
              <path d="M 2,75 L 15,43 L 23,20 L 30,2" fill="none" stroke="rgba(148, 163, 184, 0.35)" stroke-width="2.4" stroke-linecap="round" />
              <text transform="translate(11, 46) rotate(-67)" fill="rgba(148, 163, 184, 0.72)" font-size="2.7" font-weight="700" text-anchor="middle" letter-spacing="0.3">MAILOOR RD</text>

              <!-- Exact Surveyed GNDEC Bidar Campus Boundary Polygon (OSM Way 96190474: 366m x 462m) -->
              <polygon
                points="65.7,94.0 83.1,79.4 84.9,52.9 69.8,51.6 71.3,23.7 59.8,23.1 46.1,15.4 30.2,6.0 23.9,24.2 15.1,46.7 31.1,52.8 30.6,55.8 32.6,57.9 37.3,62.8 42.4,68.1 51.2,77.2 57.4,83.6"
                fill="url(#campus-acre-fill)"
                stroke="rgba(0, 240, 255, 0.65)"
                stroke-width="1.15"
                stroke-linejoin="round"
              />

              <!-- Campus Internal Roads (OSM Service Roads) -->
              <path d="M 24.3,21.1 L 42.1,27.9 L 56.5,30.6 L 60.5,31.5 L 67.9,32.0" fill="none" stroke="rgba(255, 255, 255, 0.24)" stroke-width="1.2" stroke-linecap="round" />
              <path d="M 60.5,31.5 L 59.6,44.3 L 57.5,46.6 L 56.1,52.4 L 54.4,56.1 L 51.1,55.6 L 29.8,51.4" fill="none" stroke="rgba(255, 255, 255, 0.22)" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" />
              <path d="M 59.6,44.3 L 70.3,50.9 L 84.9,52.9" fill="none" stroke="rgba(255, 255, 255, 0.16)" stroke-width="0.9" stroke-linecap="round" />

              <!-- Parking Sheds & Campus 2nd Gate (North-West) -->
              <rect x="28.5" y="10.5" width="9.5" height="6.2" rx="1" transform="rotate(18 33 13)" fill="rgba(56, 189, 248, 0.16)" stroke="rgba(56, 189, 248, 0.45)" stroke-width="0.6" />
              <text x="33.5" y="14.5" fill="rgba(186, 230, 253, 0.8)" font-size="2.3" font-weight="700" text-anchor="middle">PARKING</text>
              <circle cx="24.3" cy="21.1" r="1.8" fill="rgba(0, 240, 255, 0.35)" stroke="#00f0ff" stroke-width="0.6" />
              <text x="27.2" y="20.4" fill="rgba(0, 240, 255, 0.95)" font-size="2.6" font-weight="800" text-anchor="start">2ND GATE</text>

              <!-- Main Academic Block (West Courtyard Complex) -->
              <g transform="translate(31.5, 38) rotate(-17)">
                <rect x="-9.5" y="-8.5" width="19" height="17" rx="1.4" fill="rgba(248, 250, 252, 0.15)" stroke="rgba(248, 250, 252, 0.55)" stroke-width="0.7" />
                <rect x="-3.5" y="-3" width="7" height="6" rx="0.6" fill="rgba(6, 12, 24, 0.75)" stroke="rgba(0, 240, 255, 0.3)" stroke-width="0.4" />
              </g>
              <text x="31.5" y="38.8" fill="rgba(255, 255, 255, 0.88)" font-size="2.6" font-weight="700" text-anchor="middle">MAIN BLK</text>

              <!-- Central Fountain Garden -->
              <rect x="48.5" y="31.5" width="9.5" height="11.5" rx="1.5" fill="rgba(16, 185, 129, 0.25)" stroke="rgba(52, 211, 153, 0.45)" stroke-width="0.55" />
              <circle cx="53.2" cy="36.2" r="1.4" fill="rgba(56, 189, 248, 0.6)" />
              <text x="53.2" y="41.4" fill="rgba(167, 243, 208, 0.9)" font-size="2.0" font-weight="700" text-anchor="middle">GARDEN</text>

              <!-- 1st Year Block & Central Library -->
              <rect x="43" y="45.5" width="12" height="5.5" rx="1" fill="rgba(168, 85, 247, 0.16)" stroke="rgba(192, 132, 252, 0.45)" stroke-width="0.55" />
              <text x="49" y="49.1" fill="rgba(233, 213, 255, 0.85)" font-size="2.2" font-weight="700" text-anchor="middle">LIB / 1YR</text>

              <!-- Mechanical & Civil Workshops (North-East Blue Sheds) -->
              <rect x="61.5" y="25" width="7.8" height="17" rx="1.2" transform="rotate(8 65 33)" fill="rgba(59, 130, 246, 0.22)" stroke="rgba(96, 165, 250, 0.55)" stroke-width="0.6" />
              <text x="65.4" y="34.2" fill="rgba(191, 219, 254, 0.9)" font-size="2.3" font-weight="700" text-anchor="middle">MECH</text>

              <!-- University Auditorium -->
              <rect x="60.5" y="45" width="8.5" height="6.2" rx="1" fill="rgba(245, 158, 11, 0.20)" stroke="rgba(251, 191, 36, 0.55)" stroke-width="0.6" />
              <text x="64.8" y="48.9" fill="rgba(253, 230, 138, 0.9)" font-size="2.2" font-weight="700" text-anchor="middle">AUDI</text>

              <!-- Hostel Complex (5-Story Courtyard + Mess + Gym + Gurudwara) -->
              <g transform="translate(53, 64.5)">
                <rect x="-6.5" y="-7.5" width="13" height="15" rx="1.2" fill="rgba(0, 240, 255, 0.14)" stroke="rgba(0, 240, 255, 0.6)" stroke-width="0.65" />
                <rect x="-2.4" y="-2.8" width="4.8" height="5.6" rx="0.5" fill="rgba(6, 12, 24, 0.75)" />
              </g>
              <text x="53" y="65.3" fill="rgba(165, 243, 252, 0.95)" font-size="2.3" font-weight="800" text-anchor="middle">HOSTEL</text>

              <!-- College Ground (400m Oval Track) & Guru Bhavan -->
              <ellipse cx="72.8" cy="72.5" rx="10.2" ry="15.2" transform="rotate(14 72.8 72.5)" fill="rgba(180, 83, 9, 0.28)" stroke="rgba(251, 146, 60, 0.65)" stroke-width="0.9" />
              <ellipse cx="72.8" cy="72.5" rx="7.2" ry="12.0" transform="rotate(14 72.8 72.5)" fill="rgba(16, 185, 129, 0.16)" stroke="rgba(255, 255, 255, 0.2)" stroke-width="0.4" stroke-dasharray="1.2,1.2" />
              <text x="72.5" y="73.2" fill="rgba(254, 215, 170, 0.92)" font-size="2.4" font-weight="700" text-anchor="middle">GROUND</text>
              <rect x="79.5" y="74.5" width="3.5" height="6.5" rx="0.6" transform="rotate(28 81 77)" fill="rgba(56, 189, 248, 0.25)" stroke="rgba(56, 189, 248, 0.6)" stroke-width="0.5" />

              <!-- Route Path along Campus Avenue -->
              <path id="minimap-route-glow" d="M 24.3,21.1 L 42.1,27.9 L 56.5,30.6 L 53.2,37.2 L 34,39" fill="none" stroke="rgba(0, 240, 255, 0.18)" stroke-width="2.0" stroke-linecap="round" stroke-linejoin="round" />
              <path id="minimap-route-line" d="M 24.3,21.1 L 42.1,27.9 L 56.5,30.6 L 53.2,37.2 L 34,39" fill="none" stroke="url(#route-blue-grad)" stroke-width="0.9" stroke-opacity="0.75" stroke-linecap="round" stroke-linejoin="round" />

              <!-- Compass North Marker & Scale Bar (19 units = 100m exact scale) -->
              <g transform="translate(91, 9)">
                <circle cx="0" cy="0" r="5" fill="rgba(15, 23, 42, 0.8)" stroke="rgba(255,255,255,0.2)" stroke-width="0.5" />
                <text x="0" y="1.4" fill="#38bdf8" font-size="4.2" font-weight="800" text-anchor="middle">N</text>
              </g>
              <g transform="translate(5, 93)">
                <line x1="0" y1="0" x2="19" y2="0" stroke="rgba(255,255,255,0.75)" stroke-width="0.9" />
                <line x1="0" y1="-1.5" x2="0" y2="1.2" stroke="rgba(255,255,255,0.75)" stroke-width="0.8" />
                <line x1="19" y1="-1.5" x2="19" y2="1.2" stroke="rgba(255,255,255,0.75)" stroke-width="0.8" />
                <text x="9.5" y="-2.2" fill="rgba(226,232,240,0.85)" font-size="2.9" font-weight="700" text-anchor="middle">100 m</text>
              </g>
            </svg>
            <div id="minimap-cone" class="minimap-cone"></div>
            <div id="minimap-pin" class="minimap-pin">
              <span class="minimap-pin-pulse"></span>
            </div>
          </div>
          <div class="minimap-acres-footer" id="minimap-acres-footer">
            <span class="acres-main">25+ Acres Campus</span>
            <span class="acres-sub">Mapped: 21.55 Ac (8.72 Ha) • 366×462m</span>
          </div>
        </div>
      </footer>
    </div>

    <!-- Search Modal -->
    <div id="modal-search" class="modal-backdrop">
      <div class="modal-card">
        <button class="modal-close" data-close="modal-search">&times;</button>
        <h3 class="modal-title">Search Virtual Tour</h3>
        <p class="modal-subtitle">Find any campus facility, hostel floor, suite, or landmark.</p>
        
        <div class="search-input-wrap">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input type="text" id="global-search-input" class="search-input" placeholder="Type to search (e.g. Canteen, Room 525, Gym, Main Gate)..." autofocus />
        </div>

        <div id="search-results-container" class="search-results-list"></div>
      </div>
    </div>

    <!-- Dual Experience Welcome Modal -->
    <div id="modal-welcome" class="modal-backdrop">
      <div class="modal-card" style="max-width: 640px;">
        <button class="modal-close" data-close="modal-welcome">&times;</button>
        <h3 class="modal-title">Welcome to GNDECB Virtual Tour</h3>
        <p class="modal-subtitle">Select an experience below to begin your immersive 360° virtual walkthrough.</p>
        
        <div class="experience-grid">
          <div class="experience-card campus-card" id="btn-choose-campus">
            <div>
              <div class="exp-card-icon">🏛️</div>
              <h4>Campus 360°</h4>
              <p>Explore College Main Gate, 2nd Gate, Main Academic Block, Central Canteen, Auditorium, Sports Room, and College Ground.</p>
            </div>
            <span class="exp-card-badge">7 Key Locations</span>
          </div>

          <div class="experience-card hostel-card" id="btn-choose-hostel">
            <div>
              <div class="exp-card-icon">🏠</div>
              <h4>Hostel 360°</h4>
              <p>Explore Old Canteen, Hostel Gates 0-2, Courtyard, Reception Lobby, Mess, Gyms, Floors 1-5, Deluxe Suite 525, and Gurudwara Sahib.</p>
            </div>
            <span class="exp-card-badge">26+ VR Views</span>
          </div>
        </div>

        <button class="btn-primary" data-close="modal-welcome" style="width:100%; justify-content:center;">
          <span>Continue Exploring</span>
        </button>
      </div>
    </div>

    <!-- Booking Modal -->
    <div id="modal-booking" class="modal-backdrop">
      <div class="modal-card">
        <button class="modal-close" data-close="modal-booking">&times;</button>
        <h3 class="modal-title">Schedule a College Visit</h3>
        <p class="modal-subtitle">Book an in-person GNDECB Bidar campus tour — requests go straight to khalsas791@gmail.com.</p>
        
        <form id="form-booking">
          <div class="form-group">
            <label for="booking-name">Full Name</label>
            <input id="booking-name" name="name" type="text" class="form-input" placeholder="e.g. Harpreet Singh" required />
          </div>
          <div class="form-group">
            <label for="booking-email">Your Email Address</label>
            <input id="booking-email" name="email" type="email" class="form-input" placeholder="you@example.com" required />
          </div>
          <div class="form-group">
            <label for="booking-phone">Phone Number (Optional)</label>
            <input id="booking-phone" name="phone" type="tel" class="form-input" placeholder="e.g. +91 98765 43210" />
          </div>
          <div class="feature-grid">
            <div class="form-group" style="margin:0;">
              <label for="booking-preference">Tour Preference</label>
              <select id="booking-preference" name="tour_preference" class="form-select">
                <option value="College Tour" selected>College Tour</option>
              </select>
            </div>
            <div class="form-group" style="margin:0;">
              <label for="booking-date">Visit Date</label>
              <input id="booking-date" name="visit_date" type="date" class="form-input" min="${new Date().toISOString().split('T')[0]}" value="${new Date().toISOString().split('T')[0]}" required />
            </div>
          </div>
          <div id="booking-status" class="booking-status" role="status" aria-live="polite"></div>
          <a id="booking-mailto-fallback" class="booking-fallback-btn" href="mailto:khalsas791@gmail.com" target="_blank" rel="noopener">
            <span>Open Email App to Send to khalsas791@gmail.com</span>
          </a>
          <button type="submit" id="btn-booking-submit" class="btn-primary" style="width:100%; justify-content:center; margin-top:1rem; padding:0.8rem;">
            <span>Confirm Visit Appointment</span>
          </button>
        </form>
      </div>
    </div>

    <!-- Feature Info Modal -->
    <div id="modal-info" class="modal-backdrop">
      <div class="modal-card">
        <button class="modal-close" data-close="modal-info">&times;</button>
        <h3 id="info-title" class="modal-title">Feature Detail</h3>
        <p id="info-subtitle" class="modal-subtitle">GNDECB Specifications</p>
        <div id="info-content" style="color: var(--text-muted); font-size: 0.92rem; line-height: 1.6; margin-bottom: 1.5rem;">
          Detailed information about this area.
        </div>
        <button class="btn-primary" data-close="modal-info" style="width:100%; justify-content:center;">
          <span>Close Information</span>
        </button>
      </div>
    </div>

    <!-- Navigation Help Modal -->
    <div id="modal-help" class="modal-backdrop">
      <div class="modal-card">
        <button class="modal-close" data-close="modal-help">&times;</button>
        <h3 class="modal-title">360° Navigation & Guide</h3>
        <p class="modal-subtitle">Interactive Google Street View style Virtual Navigation System.</p>
        
        <div class="feature-grid">
          <div class="feature-item">
            <div class="feature-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>
            </div>
            <div class="feature-info">
              <h4>Unified 360° Campus</h4>
              <p>Explore academic blocks, labs, library, auditorium, grounds, and 5-floor hostel wings seamlessly in one connected virtual tour.</p>
            </div>
          </div>
          <div class="feature-item">
            <div class="feature-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 8v8M8 12h8"/></svg>
            </div>
            <div class="feature-info">
              <h4>D-Pad & Hotspot Controls</h4>
              <p>Use FRONT, BACK, LEFT, and RIGHT buttons or click glowing 3D arrows to walk between connected rooms and areas.</p>
            </div>
          </div>
          <div class="feature-item">
            <div class="feature-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            </div>
            <div class="feature-info">
              <h4>Instant Search</h4>
              <p>Press <strong>Ctrl + K</strong> or click Search to jump to any room, building, or facility instantly.</p>
            </div>
          </div>
          <div class="feature-item">
            <div class="feature-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z"/></svg>
            </div>
            <div class="feature-info">
              <h4>Mouse & Keyboard</h4>
              <p>Drag to look around, scroll to zoom in/out, or use W/A/S/D and Arrow keys on desktop.</p>
            </div>
          </div>
        </div>

        <div style="display:flex; gap:0.75rem; flex-wrap:wrap;">
          <button type="button" id="btn-help-book" class="btn-search" style="flex:1; min-width:160px; justify-content:center; padding:0.7rem 1rem; border-color:rgba(0,240,255,0.4); color:#ffffff;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <span>Book Visit Appointment</span>
          </button>
          <button class="btn-primary" data-close="modal-help" style="flex:1; min-width:160px; justify-content:center;">
            <span>Got it, Start Exploring!</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Toast Notification Container -->
    <div id="toast-container" class="toast-container"></div>
    </div> <!-- Close #tour-viewer -->
  `;

  renderSceneQuickBar();
  setupEventListeners();
  setupPortalEventListeners();
  handleInitialRoute();
}

// ============================================================================
// THREE.JS EQUIRECTANGULAR 360 VIEWER
// ============================================================================
function getOptimalPixelRatio() {
  const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
  const isDesktop = typeof window !== 'undefined' && window.innerWidth > 768;
  // Balanced pixel density: crisp 1.25x-1.5x on PC for instant GPU response, up to 2.0x on mobile Retina
  if (isDesktop) {
    return Math.min(Math.max(dpr, 1.25), 1.5);
  }
  return Math.min(dpr, 2.0);
}

function createPanoramaMaterial() {
  const dummyTex = new THREE.DataTexture(new Uint8Array([10, 15, 29, 255]), 1, 1);
  dummyTex.needsUpdate = true;

  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: dummyTex },
      uHasMap: { value: 0.0 },
      uFallbackColor: { value: new THREE.Color(0x0a0f1d) },
      uTexelSize: { value: new THREE.Vector2(1 / 4096, 1 / 2048) },
      uLodBias: { value: -0.65 },
      uSharpness: { value: 0.44 },
      uFov: { value: fov }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform vec3 uFallbackColor;
      uniform vec2 uTexelSize;
      uniform float uLodBias;
      uniform float uSharpness;
      uniform float uFov;
      varying vec2 vUv;

      float getLuma(vec3 c) {
        return dot(c, vec3(0.2126, 0.7152, 0.0722));
      }

      void main() {
        if (uHasMap < 0.5) {
          gl_FragColor = vec4(uFallbackColor, 1.0);
          return;
        }

        // Scale adaptive sharpen kernel cleanly across zoomed-out and zoomed-in FOVs
        float scale = clamp(uFov / 55.0, 0.85, 2.25);
        vec2 stepUv = uTexelSize * scale;

        vec3 c = texture2D(uMap, vUv, uLodBias).rgb;
        vec3 n = texture2D(uMap, vec2(vUv.x, clamp(vUv.y - stepUv.y, 0.001, 0.999)), uLodBias).rgb;
        vec3 s = texture2D(uMap, vec2(vUv.x, clamp(vUv.y + stepUv.y, 0.001, 0.999)), uLodBias).rgb;
        vec3 w = texture2D(uMap, vec2(vUv.x - stepUv.x, vUv.y), uLodBias).rgb;
        vec3 e = texture2D(uMap, vec2(vUv.x + stepUv.x, vUv.y), uLodBias).rgb;

        vec3 minRGB = min(c, min(min(n, s), min(w, e)));
        vec3 maxRGB = max(c, max(max(n, s), max(w, e)));

        // Halo-clamped FidelityFX CAS-inspired edge crispness
        vec3 blur = (n + s + w + e) * 0.25;
        vec3 detail = c - blur;
        float contrast = getLuma(maxRGB - minRGB);
        float weight = uSharpness * clamp(1.0 - contrast * 1.15, 0.16, 1.0);

        vec3 crisp = clamp(c + detail * (weight * 2.2), minRGB * 0.96, maxRGB * 1.04);

        // Clean Google Street View style micro-vibrance boost (subtle, zero oversaturation)
        float lum = getLuma(crisp);
        crisp = clamp(mix(vec3(lum), crisp, 1.05), 0.0, 1.0);

        gl_FragColor = vec4(crisp, 1.0);
        #include <colorspace_fragment>
      }
    `
  });
}

function setTargetFov(nextFov, showHud = true) {
  const maxFov = getMaxZoomOutFov();
  targetFov = Math.max(MIN_ZOOM_IN_FOV, Math.min(maxFov, nextFov));
  if (!showHud) return;

  const hud = document.getElementById('zoom-hud-pill');
  if (!hud) return;

  const fullFov = getSystemZoomOutFov();
  const ratio = fullFov / targetFov;
  if (targetFov >= fullFov - 2) {
    hud.textContent = `Full View • ${Math.round(targetFov)}°`;
  } else {
    hud.textContent = `${ratio.toFixed(1)}× Zoom`;
  }

  hud.classList.add('visible');
  if (zoomHudTimer) clearTimeout(zoomHudTimer);
  zoomHudTimer = setTimeout(() => {
    hud.classList.remove('visible');
  }, 1300);
}

async function ensureThreeViewer() {
  if (renderer && camera && scene && THREE) return;
  if (threeViewerPromise) return threeViewerPromise;
  threeViewerPromise = (async () => {
    await loadThreeModule();
    if (!renderer) {
      initThreeViewer();
    }
  })();
  try {
    await threeViewerPromise;
  } finally {
    threeViewerPromise = null;
  }
}

function startRenderLoop() {
  dirtyRenderFrames = Math.max(dirtyRenderFrames, 6);
  if (!isTourActive || animationFrameId !== null || !renderer || !scene || !camera) return;
  animationFrameId = requestAnimationFrame(animate);
}

function stopRenderLoop() {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = null;
  }
}

function initThreeViewer() {
  const canvas = document.getElementById('webgl-canvas');
  if (!canvas || !THREE) return;

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(fov, window.innerWidth / window.innerHeight, 1, 1100);
  camera.target = new THREE.Vector3(0, 0, 0);

  // Smooth high-performance sphere geometry (96 x 64 segments = crisp geometry, 2.5x lighter vertex load on PC iGPUs)
  const geometry = new THREE.SphereGeometry(500, 96, 64);
  geometry.scale(-1, 1, 1); // Invert sphere so texture displays on inner surface

  // Google Street View sharpness shader: trilinear mipmaps + negative LOD bias + CAS sharpening
  panoramaMaterial = createPanoramaMaterial();
  sphereMesh = new THREE.Mesh(geometry, panoramaMaterial);
  scene.add(sphereMesh);

  // Fast swap-chain presentation (preserveDrawingBuffer: false; snapshots render synchronously on demand)
  renderer = new THREE.WebGLRenderer({
    canvas: canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false
  });
  renderer.setPixelRatio(getOptimalPixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  // Pre-compile GLSL shader right away so first panorama swap has zero shader hitch
  renderer.compile(scene, camera);

  const interactionRoot = document.getElementById('tour-viewer') || canvas;
  interactionRoot.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('resize', onWindowResize);
  interactionRoot.addEventListener('wheel', onDocumentMouseWheel, { passive: false });

  if (isTourActive) {
    startRenderLoop();
  }
}

// ============================================================================
// SCENE & EXPERIENCE SWITCHING LOGIC
// ============================================================================

/**
 * Switch experience mode ('campus' or 'hostel')
 */
function setExperienceSection(section, skipLoad = false) {
  if (currentSection === section) return;

  currentSection = section;

  // Update brand header
  const appMainTitle = document.getElementById('app-main-title');
  if (appMainTitle) {
    appMainTitle.textContent = section === 'campus' ? 'GNDECB CAMPUS 360°' : 'GNDECB 360° TOUR';
  }

  renderSceneQuickBar();

  if (!skipLoad) {
    const targetScene = section === 'campus' ? lastVisitedCampusScene : lastVisitedHostelScene;
    loadScene(targetScene);
    showToast(`Switched to ${ALL_SECTIONS[section].title}`);
  }
}

/**
 * Render horizontal quick switcher bar based on active section
 */
function renderSceneQuickBar() {
  const container = document.getElementById('scene-switcher-nav');
  if (!container) return;

  const viewpoints = getSectionViewpoints(currentSection);
  container.innerHTML = Object.values(viewpoints).map(vp => `
    <button class="scene-btn ${vp.id === currentSceneId ? 'active' : ''}" data-scene="${vp.id}" title="${vp.name}">
      <span>${vp.name}</span>
    </button>
  `).join('');
}

/**
 * Update Google Maps mobile place sheet with current scene details
 */
function updateMobilePlaceSheet(viewpoint) {
  if (!viewpoint) return;
  const title = document.getElementById('place-sheet-title');
  if (title) title.textContent = viewpoint.name;

  const badge = document.getElementById('place-sheet-badge');
  if (badge) {
    badge.textContent = viewpoint.floorLabel || (currentSection === 'campus' ? 'Campus' : 'Hostel');
  }

  const sub = document.getElementById('place-sheet-sub');
  if (sub) {
    sub.textContent = viewpoint.subtitle || (viewpoint.category ? `${viewpoint.category} • GNDEC Bidar` : 'Guru Nanak Dev Engineering College');
  }
}

/**
 * Reorient camera view smoothly to True North (0° N, 0° lat) like Google Maps
 */
function reorientToNorth() {
  const norm = ((lon % 360) + 360) % 360;
  const destLon = norm > 180 ? 360 : 0;
  targetLon = lon + (destLon - norm);
  targetLat = 0;
  showToast('🧭 Aligned to True North (0° N)');
}

function resetToFullView() {
  const fullFov = getSystemZoomOutFov();
  targetLat = 0;
  setTargetFov(fullFov, true);
}

/**
 * High-Performance Asynchronous Texture Loader with Off-Thread Image Decoding & LRU Cache
 */
function setCachedTexture(url, texture) {
  if (textureCache.has(url)) {
    textureCache.delete(url);
  }
  textureCache.set(url, texture);

  const activeImageUrl = getViewpoint(currentSceneId)?.image;
  while (textureCache.size > MAX_CACHED_TEXTURES) {
    const oldestKey = textureCache.keys().next().value;
    if (!oldestKey) break;
    if (oldestKey === activeImageUrl && textureCache.size > 1) {
      const activeTex = textureCache.get(oldestKey);
      textureCache.delete(oldestKey);
      textureCache.set(oldestKey, activeTex);
      continue;
    }
    if (oldestKey === activeImageUrl) break;
    const evicted = textureCache.get(oldestKey);
    textureCache.delete(oldestKey);
    evicted?.dispose?.();
  }
}

function loadDecodedImage(url, fetchPriority = 'high') {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    if ('fetchPriority' in img) {
      img.fetchPriority = fetchPriority;
    }
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

function getOrLoadTexture(url, fetchPriority = 'high') {
  if (textureCache.has(url)) {
    const cached = textureCache.get(url);
    textureCache.delete(url);
    textureCache.set(url, cached);
    return Promise.resolve(cached);
  }
  if (pendingTextureLoads.has(url)) {
    return pendingTextureLoads.get(url);
  }

  const p = Promise.all([loadDecodedImage(url, fetchPriority), loadThreeModule()])
    .then(([img, ThreeMod]) => {
      const texture = new ThreeMod.Texture(img);
      texture.colorSpace = ThreeMod.SRGBColorSpace;
      texture.generateMipmaps = true;
      texture.minFilter = ThreeMod.LinearMipmapLinearFilter;
      texture.magFilter = ThreeMod.LinearFilter;
      const maxAniso = renderer ? renderer.capabilities.getMaxAnisotropy() : 16;
      texture.anisotropy = Math.min(16, maxAniso || 16);
      texture.wrapS = ThreeMod.RepeatWrapping;
      texture.wrapT = ThreeMod.ClampToEdgeWrapping;
      texture.needsUpdate = true;

      setCachedTexture(url, texture);
      pendingTextureLoads.delete(url);
      return texture;
    })
    .catch((err) => {
      pendingTextureLoads.delete(url);
      throw err;
    });

  pendingTextureLoads.set(url, p);
  return p;
}

/**
 * Priority-ordered, sequential background neighbor preloader:
 * Prevents network/main-thread saturation on initial scene load.
 */
function preloadNeighbors(viewpoint) {
  if (!viewpoint) return;
  const conn = typeof navigator !== 'undefined' ? navigator.connection : null;
  if (conn?.saveData) return;

  const orderedIds = [];
  const seen = new Set();
  const addId = (id) => {
    if (id && !seen.has(id)) {
      seen.add(id);
      orderedIds.push(id);
    }
  };

  // Prioritize forward direction, then arrow hotspots, then side/back exits
  if (viewpoint.connections?.forward) addId(viewpoint.connections.forward);
  if (viewpoint.hotspots) {
    viewpoint.hotspots.forEach(hs => addId(hs.targetScene));
  }
  if (viewpoint.connections) {
    Object.values(viewpoint.connections).forEach(addId);
  }

  const maxPreloads = (conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') ? 1 : orderedIds.length;
  const urlsToPreload = [];
  for (const id of orderedIds.slice(0, maxPreloads)) {
    const nextVp = getViewpoint(id);
    if (nextVp && nextVp.hasImage && nextVp.image && !textureCache.has(nextVp.image)) {
      urlsToPreload.push(nextVp.image);
    }
  }
  if (urlsToPreload.length === 0) return;

  const sessionToken = activeLoadToken;
  const schedule = typeof requestIdleCallback === 'function'
    ? (fn) => requestIdleCallback(fn, { timeout: 600 })
    : (fn) => setTimeout(fn, 350);

  schedule(async () => {
    for (const url of urlsToPreload) {
      if (activeLoadToken !== sessionToken || !isTourActive) break;
      try {
        await getOrLoadTexture(url, 'low');
      } catch {
        // Ignore background preload failure
      }
    }
  });
}

/**
 * Smoothly apply texture to the 360 sphere without visual stutter
 * Automatically aligns camera yaw and pitch down the pathway
 */
function applySceneTexture(texture, viewpoint, arrivalHeading = null) {
  if (panoramaMaterial && panoramaMaterial.uniforms) {
    const maxTex = renderer ? renderer.capabilities.maxTextureSize : 8192;
    const rawW = texture.image?.width || 4096;
    const rawH = texture.image?.height || 2048;
    const gpuW = Math.min(rawW, maxTex);
    const gpuH = Math.min(rawH, maxTex);
    panoramaMaterial.uniforms.uMap.value = texture;
    panoramaMaterial.uniforms.uHasMap.value = 1.0;
    panoramaMaterial.uniforms.uTexelSize.value.set(1 / gpuW, 1 / gpuH);
  }
  
  // Floor/building transitions: automatically points camera straight down the path
  let newLon = 180;
  if (arrivalHeading !== null && arrivalHeading !== undefined) {
    newLon = arrivalHeading;
  } else if (viewpoint.yaw !== undefined) {
    newLon = viewpoint.yaw;
  } else if (viewpoint.targetHeading !== undefined) {
    newLon = viewpoint.targetHeading;
  } else if (viewpoint.initialLon !== undefined) {
    newLon = viewpoint.initialLon;
  }

  let newLat = 0;
  if (viewpoint.pitch !== undefined) {
    newLat = viewpoint.pitch;
  } else if (viewpoint.initialLat !== undefined) {
    newLat = viewpoint.initialLat;
  }

  // Instantly lock camera heading to target direction so user doesn't have to manually look for the path
  lon = newLon;
  targetLon = newLon;
  lat = newLat;
  targetLat = newLat;
  velocityLon = 0;
  velocityLat = 0;

  updateMinimapPin();
  renderHotspots();
}

/**
 * Load a specific viewpoint with instant cache delivery, blurred loading skeleton curtain,
 * and smooth crossfades
 */
export async function loadScene(sceneId, arrivalHeading = null) {
  const targetViewpoint = getViewpoint(sceneId);
  if (!targetViewpoint) {
    console.error(`[Navigation] Viewpoint with id "${sceneId}" not found.`);
    return;
  }

  // Ensure section aligns without triggering an extra intermediate scene fetch
  if (targetViewpoint.section !== currentSection) {
    setExperienceSection(targetViewpoint.section, true);
  }

  currentSceneId = sceneId;
  targetFov = getSystemZoomOutFov();
  if (currentSection === 'campus') {
    lastVisitedCampusScene = sceneId;
  } else {
    lastVisitedHostelScene = sceneId;
  }

  // Update Header details
  const sceneTitleHeader = document.getElementById('scene-title-header');
  if (sceneTitleHeader) sceneTitleHeader.textContent = targetViewpoint.name;

  // Update Google Maps mobile capsule details
  const mobileSceneTitle = document.getElementById('mobile-scene-title');
  if (mobileSceneTitle) mobileSceneTitle.textContent = targetViewpoint.name;
  const mobileSceneSub = document.getElementById('mobile-scene-sub');
  if (mobileSceneSub) {
    const floorInfo = targetViewpoint.floorLabel || (currentSection === 'campus' ? 'Campus 360°' : 'Hostel 360°');
    mobileSceneSub.textContent = `${floorInfo} • Search 135+ views`;
  }

  // Update Google Maps mobile bottom sheet
  updateMobilePlaceSheet(targetViewpoint);

  // Update breadcrumb
  const breadcrumbContainer = document.getElementById('breadcrumb-trail');
  if (breadcrumbContainer && targetViewpoint.breadcrumb) {
    breadcrumbContainer.innerHTML = targetViewpoint.breadcrumb.map((item, idx, arr) => `
      <span class="${idx === arr.length - 1 ? 'active' : ''}">${item}</span>
      ${idx < arr.length - 1 ? '<span class="breadcrumb-sep">&gt;</span>' : ''}
    `).join('');
  }

  // Update active state on quick bar
  document.querySelectorAll('.scene-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.scene === sceneId);
  });

  // Update Directional D-Pad controls
  updateDPadControls(targetViewpoint);

  // Handle Real Panorama vs Pending Panorama
  const pendingOverlay = document.getElementById('panorama-pending-overlay');
  const webglCanvas = document.getElementById('webgl-canvas');
  const loaderCurtain = document.getElementById('scene-loader-curtain');
  const loaderCurtainBg = document.getElementById('loader-curtain-bg');
  const loaderNodeLabel = document.getElementById('loader-node-label');
  const loaderNodeSub = document.getElementById('loader-node-sub');

  if (targetViewpoint.hasImage && targetViewpoint.image) {
    if (pendingOverlay) pendingOverlay.classList.remove('active');
    if (webglCanvas) webglCanvas.classList.remove('blurred');

    const imageUrl = targetViewpoint.image;
    const isCached = textureCache.has(imageUrl) && !!renderer;
    const thisLoadToken = ++activeLoadToken;

    // Fast-path: If texture & WebGL viewer are already ready in memory, swap INSTANTLY
    if (isCached) {
      if (loaderTimeout) { clearTimeout(loaderTimeout); loaderTimeout = null; }
      showLoader(false);
      if (loaderCurtain) loaderCurtain.classList.remove('active');
      applySceneTexture(textureCache.get(imageUrl), targetViewpoint, arrivalHeading);
      startRenderLoop();
      preloadNeighbors(targetViewpoint);
      return;
    }

    // Start panorama download/decode IN PARALLEL with Three.js initialization (zero waterfall!)
    const texPromise = getOrLoadTexture(imageUrl, 'high');
    const viewerPromise = ensureThreeViewer();

    // Clear previous hotspots immediately so old arrows don't linger while new scene loads
    const hotspotsContainer = document.getElementById('hotspots-overlay');
    if (hotspotsContainer) hotspotsContainer.innerHTML = '';

    // Only display loader curtain/spinner if loading takes longer than 140ms (prevents dark flicker on fast PC loads)
    if (loaderTimeout) clearTimeout(loaderTimeout);
    loaderTimeout = setTimeout(() => {
      if (activeLoadToken !== thisLoadToken) return;
      if (loaderCurtain) {
        if (loaderCurtainBg) {
          loaderCurtainBg.style.backgroundImage = `url("${imageUrl}")`;
        }
        if (loaderNodeLabel) {
          loaderNodeLabel.textContent = targetViewpoint.name;
        }
        if (loaderNodeSub) {
          loaderNodeSub.textContent = targetViewpoint.subtitle || 'High-Definition Panorama';
        }
        loaderCurtain.classList.add('active');
      }
      showLoader(true, `Loading 360° view for ${targetViewpoint.name}...`);
    }, 140);

    Promise.all([texPromise, viewerPromise])
      .then(([texture]) => {
        if (activeLoadToken !== thisLoadToken) return;
        if (loaderTimeout) { clearTimeout(loaderTimeout); loaderTimeout = null; }
        showLoader(false);

        // Apply texture and camera heading alignment
        applySceneTexture(texture, targetViewpoint, arrivalHeading);
        dirtyRenderFrames = Math.max(dirtyRenderFrames, 6);
        startRenderLoop();
        preloadNeighbors(targetViewpoint);

        // Crossfade to new 360 node only once high-res texture is fully loaded
        if (loaderCurtain) {
          loaderCurtain.classList.remove('active');
        }
      })
      .catch((err) => {
        if (activeLoadToken !== thisLoadToken) return;
        if (loaderTimeout) { clearTimeout(loaderTimeout); loaderTimeout = null; }
        console.warn(`[TextureLoader] Image failed to load at ${imageUrl}:`, err);
        showLoader(false);
        if (loaderCurtain) {
          loaderCurtain.classList.remove('active');
        }
        showToast(`Image not found at ${imageUrl}`);
      });
  } else {
    // Pending Panorama state (e.g. campus location awaiting photography)
    await ensureThreeViewer();
    if (loaderTimeout) { clearTimeout(loaderTimeout); loaderTimeout = null; }
    showLoader(false);
    if (loaderCurtain) {
      loaderCurtain.classList.remove('active');
    }
    if (webglCanvas) webglCanvas.classList.add('blurred');
    if (panoramaMaterial && panoramaMaterial.uniforms) {
      panoramaMaterial.uniforms.uHasMap.value = 0.0;
    }
    if (pendingOverlay) {
      pendingOverlay.classList.add('active');
      document.getElementById('pending-title').textContent = targetViewpoint.name;
      document.getElementById('pending-subtitle').textContent = targetViewpoint.subtitle || '';
      document.getElementById('pending-path').textContent = targetViewpoint.expectedPath || targetViewpoint.image;
    }
    updateMinimapPin();
    renderHotspots();
  }
}

/**
 * Update Directional D-Pad buttons state (FRONT, BACK, LEFT, RIGHT)
 * If there is a connected scene, navigates to it. If not, smoothly rotates the camera view!
 */
function updateDPadControls(viewpoint) {
  const directions = ['forward', 'back', 'left', 'right'];
  directions.forEach(dir => {
    const btn = document.getElementById(`dpad-btn-${dir}`);
    const tip = document.getElementById(`dpad-tip-${dir}`);
    const targetId = getConnectedSceneId(viewpoint.id, dir);

    if (btn) {
      if (targetId) {
        btn.disabled = false;
        btn.dataset.target = targetId;
        btn.removeAttribute('data-turn');
        const targetVp = getViewpoint(targetId);
        if (tip && targetVp) {
          tip.textContent = `${dir.toUpperCase()}: ${targetVp.name}`;
        }
      } else {
        btn.disabled = false;
        btn.removeAttribute('data-target');
        btn.dataset.turn = dir;
        if (tip) {
          tip.textContent = dir === 'left' ? 'Turn Left (45°)' :
                            dir === 'right' ? 'Turn Right (45°)' :
                            dir === 'back' ? 'Turn Around (180°)' : 'Look Forward';
        }
      }
    }
  });
}

function showLoader(visible, text = 'Loading 360° Scene...') {
  const loader = document.getElementById('loader-overlay');
  const loaderText = document.getElementById('loader-text');
  if (loaderText) loaderText.textContent = text;
  if (loader) {
    loader.classList.toggle('active', visible);
  }
}

// ============================================================================
// HOTSPOTS & 3D OVERLAYS
// ============================================================================
function renderHotspots() {
  const container = document.getElementById('hotspots-overlay');
  if (!container) return;
  container.innerHTML = '';

  const viewpoint = getViewpoint(currentSceneId);
  if (!viewpoint || !viewpoint.hotspots) return;

  viewpoint.hotspots.forEach((hs, idx) => {
    const el = document.createElement('div');
    el.className = 'hotspot-item';
    el.dataset.index = idx;

    if (hs.type === 'arrow') {
      const arrowDirClass = hs.arrowDir ? `dir-${hs.arrowDir}` : 'dir-forward';
      el.innerHTML = `
        <div class="streetview-arrow ${arrowDirClass}" title="${hs.title}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="18 15 12 9 6 15"/>
          </svg>
        </div>
        <div class="hotspot-label">
          <div class="hotspot-title">${hs.title}</div>
          <span class="hotspot-sub">${hs.subtitle}</span>
        </div>
      `;
    } else {
      el.innerHTML = `
        <div class="hotspot-pulse">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>
          </svg>
        </div>
        <div class="hotspot-label">
          <div class="hotspot-title">${hs.title}</div>
          <span class="hotspot-sub">${hs.subtitle}</span>
        </div>
      `;
    }

    // Prefetch target scene on hover for instantaneous click response
    el.addEventListener('pointerenter', () => {
      if (hs.targetScene) {
        const targetVp = getViewpoint(hs.targetScene);
        if (targetVp && targetVp.hasImage && targetVp.image && !textureCache.has(targetVp.image)) {
          getOrLoadTexture(targetVp.image);
        }
      }
    });

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (hs.targetScene) {
        loadScene(hs.targetScene, hs.targetHeading);
      } else if (hs.info) {
        showInfoModal(hs.title, hs.subtitle, hs.info);
      }
    });

    container.appendChild(el);
  });
}

function updateHotspotsPosition() {
  if (!THREE || !camera) return;
  const viewpoint = getViewpoint(currentSceneId);
  if (!viewpoint || !viewpoint.hotspots) return;

  const elements = document.querySelectorAll('.hotspot-item');

  viewpoint.hotspots.forEach((hs, idx) => {
    const el = elements[idx];
    if (!el) return;

    const phi = THREE.MathUtils.degToRad(90 - hs.lat);
    const theta = THREE.MathUtils.degToRad(hs.lon);

    const position = new THREE.Vector3(
      500 * Math.sin(phi) * Math.cos(theta),
      500 * Math.cos(phi),
      500 * Math.sin(phi) * Math.sin(theta)
    );

    const projectedVector = position.clone().project(camera);

    if (projectedVector.z > 1) {
      el.classList.add('hidden');
      return;
    }

    el.classList.remove('hidden');

    const x = (projectedVector.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-(projectedVector.y * 0.5) + 0.5) * window.innerHeight;

    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
  });
}

// ============================================================================
// CAMERA CONTROLS & ANIMATION LOOP
// ============================================================================
const NON_DRAG_WIDGET_SELECTOR = [
  '.header-nav',
  '.compass-widget',
  '.dpad-container',
  '.dock-controls',
  '.minimap-card',
  '.hotspot-item',
  '.mobile-place-sheet',
  '.mobile-chips-bar',
  '.mobile-right-rail',
  '.modal-backdrop',
  '.panorama-pending-overlay',
  '.toast-container',
  'button',
  'a',
  'input',
  'select',
  'textarea'
].join(', ');

function onPointerDown(event) {
  if (!isTourActive || event.button > 0) return;
  if (event.target?.closest?.(NON_DRAG_WIDGET_SELECTOR)) return;

  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  isUserInteracting = true;
  velocityLon = 0;
  velocityLat = 0;
  if (event.pointerType === 'mouse') {
    document.body.style.cursor = 'grabbing';
  }

  if (activePointers.size === 1) {
    onPointerDownMouseX = event.clientX;
    onPointerDownMouseY = event.clientY;
    onPointerDownLon = lon;
    onPointerDownLat = lat;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    lastPointerTime = performance.now();
  } else if (activePointers.size === 2) {
    // Multi-touch pinch-to-zoom initialization
    const pts = Array.from(activePointers.values());
    initialPinchDistance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    pinchStartFov = targetFov;
  }

  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', onPointerUp);
}

function onPointerMove(event) {
  if (!activePointers.has(event.pointerId)) return;
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

  if (activePointers.size === 1) {
    const now = performance.now();
    const dt = Math.max(1, now - lastPointerTime);
    const dx = event.clientX - lastPointerX;
    const dy = event.clientY - lastPointerY;

    // Responsive Street View pan sensitivity across the full PC & touch screen (scales gently with zoom FOV)
    const dragSensitivity = event.pointerType === 'touch'
      ? 0.32
      : 0.26 * Math.max(0.45, Math.min(1.25, fov / 100));

    // Calculate angular velocity (degrees/ms) for smooth momentum release
    velocityLon = -(dx * dragSensitivity) / dt;
    velocityLat = (dy * dragSensitivity) / dt;

    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    lastPointerTime = now;

    targetLon = (onPointerDownMouseX - event.clientX) * dragSensitivity + onPointerDownLon;
    targetLat = Math.max(-85, Math.min(85, (event.clientY - onPointerDownMouseY) * dragSensitivity + onPointerDownLat));
  } else if (activePointers.size === 2 && initialPinchDistance) {
    // Multi-touch pinch-to-zoom calculation
    const pts = Array.from(activePointers.values());
    const currentDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (initialPinchDistance > 10 && currentDist > 10) {
      const pinchRatio = initialPinchDistance / currentDist;
      setTargetFov(pinchStartFov * pinchRatio, true);
    }
  }
}

function onPointerUp(event) {
  activePointers.delete(event.pointerId);

  if (activePointers.size === 0) {
    isUserInteracting = false;
    initialPinchDistance = null;
    document.body.style.cursor = '';
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('pointercancel', onPointerUp);

    // Limit maximum flick velocity for natural Street View feel
    const maxVelocity = 0.65;
    velocityLon = Math.max(-maxVelocity, Math.min(maxVelocity, velocityLon));
    velocityLat = Math.max(-maxVelocity, Math.min(maxVelocity, velocityLat));
  } else if (activePointers.size === 1) {
    // Reset drag reference to remaining pointer
    const remaining = Array.from(activePointers.values())[0];
    onPointerDownMouseX = remaining.x;
    onPointerDownMouseY = remaining.y;
    onPointerDownLon = lon;
    onPointerDownLat = lat;
    lastPointerX = remaining.x;
    lastPointerY = remaining.y;
    lastPointerTime = performance.now();
    initialPinchDistance = null;
  }
}

function onDocumentMouseWheel(event) {
  if (!isTourActive) return;
  if (event.target?.closest?.('.modal-backdrop.active, .scene-switcher, .search-results, .drawer-content')) return;
  event.preventDefault();
  // Support horizontal PC trackpad panning cleanly alongside scroll-wheel zoom
  if (!event.ctrlKey && Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.4) {
    targetLon += event.deltaX * 0.18;
    dirtyRenderFrames = Math.max(dirtyRenderFrames, 4);
    return;
  }
  setTargetFov(targetFov + event.deltaY * 0.05, true);
}

function onWindowResize() {
  if (!camera || !renderer) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  if (targetFov >= 85) {
    targetFov = getSystemZoomOutFov();
  }
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(getOptimalPixelRatio());
  renderHotspots();
  dirtyRenderFrames = Math.max(dirtyRenderFrames, 4);
}

function animate() {
  if (!isTourActive || !renderer || !scene || !camera || !THREE) {
    animationFrameId = null;
    return;
  }
  animationFrameId = requestAnimationFrame(animate);

  if (!isUserInteracting) {
    // Street View momentum with 0.94 friction decay
    if (Math.abs(velocityLon) > 0.001) {
      targetLon += velocityLon * 16;
      velocityLon *= 0.94;
    } else {
      velocityLon = 0;
    }

    if (Math.abs(velocityLat) > 0.001) {
      targetLat += velocityLat * 16;
      velocityLat *= 0.94;
    } else {
      velocityLat = 0;
    }

    if (isAutoRotating && Math.abs(velocityLon) < 0.01) {
      targetLon += 0.08;
    }
  }

  // Shortest angular difference wrapping prevents slow 360-degree multi-second rotations
  let diffLon = (targetLon - lon) % 360;
  if (diffLon > 180) diffLon -= 360;
  if (diffLon < -180) diffLon += 360;
  const diffLat = targetLat - lat;
  const diffFov = targetFov - fov;

  const needsRender =
    dirtyRenderFrames > 0 ||
    isUserInteracting ||
    isAutoRotating ||
    velocityLon !== 0 ||
    velocityLat !== 0 ||
    Math.abs(diffLon) >= 0.005 ||
    Math.abs(diffLat) >= 0.005 ||
    Math.abs(diffFov) >= 0.005;

  if (!needsRender) return;
  if (dirtyRenderFrames > 0) dirtyRenderFrames--;

  lon += Math.abs(diffLon) < 0.005 ? diffLon : diffLon * 0.35;
  lat += Math.abs(diffLat) < 0.005 ? diffLat : diffLat * 0.35;
  fov += Math.abs(diffFov) < 0.005 ? diffFov : diffFov * 0.25;

  lat = Math.max(-85, Math.min(85, lat));

  camera.fov = fov;
  camera.updateProjectionMatrix();
  if (panoramaMaterial && panoramaMaterial.uniforms) {
    panoramaMaterial.uniforms.uFov.value = fov;
  }

  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon);

  camera.target.x = 500 * Math.sin(phi) * Math.cos(theta);
  camera.target.y = 500 * Math.cos(phi);
  camera.target.z = 500 * Math.sin(phi) * Math.sin(theta);

  camera.lookAt(camera.target);

  updateCompassUI(lon);
  updateHotspotsPosition();
  renderer.render(scene, camera);
}

function updateCompassUI(angle) {
  const normAngle = ((angle % 360) + 360) % 360;
  const compassDial = document.getElementById('compass-dial');
  const compassHeading = document.getElementById('compass-heading');
  const miniCompassDial = document.getElementById('mini-compass-dial');
  const sheetHeadingLabel = document.getElementById('sheet-heading-label');

  if (compassDial) compassDial.style.transform = `rotate(${-normAngle}deg)`;
  if (miniCompassDial) miniCompassDial.style.transform = `rotate(${-normAngle}deg)`;

  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const dirIdx = Math.round(normAngle / 45) % 8;
  const headingText = `${Math.round(normAngle)}° ${directions[dirIdx]}`;

  if (compassHeading) compassHeading.textContent = headingText;
  if (sheetHeadingLabel) sheetHeadingLabel.textContent = headingText;

  const minimapCone = document.getElementById('minimap-cone');
  if (minimapCone) minimapCone.style.transform = `translate(-50%, -100%) rotate(${normAngle}deg)`;
}

function updateMinimapPin() {
  const pin = document.getElementById('minimap-pin');
  const cone = document.getElementById('minimap-cone');
  const levelText = document.getElementById('minimap-level');
  const sectionTag = document.getElementById('minimap-section-tag');
  
  const viewpoint = getViewpoint(currentSceneId);
  if (!viewpoint) return;

  const pos = viewpoint.minimapPos;
  if (pin && cone && pos) {
    pin.style.top = pos.top;
    pin.style.left = pos.left;
    cone.style.top = pos.top;
    cone.style.left = pos.left;
  }
  if (levelText) {
    levelText.textContent = viewpoint.floorLabel || currentSceneId.toUpperCase();
  }
  if (sectionTag) {
    sectionTag.textContent = 'GNDEC Map';
  }
}

// ============================================================================
// SNAPSHOT, SEARCH & MODAL HELPERS
// ============================================================================
function captureSnapshot() {
  if (!renderer || !scene || !camera) {
    showToast('Viewer is still initializing...');
    return;
  }
  try {
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `GNDECB_360_${currentSection}_${currentSceneId}_${Date.now()}.png`;
    link.href = dataUrl;
    link.click();
    showToast('HD 360° Snapshot Saved to Downloads!');
  } catch (err) {
    showToast('Failed to capture snapshot');
  }
}

function showModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add('active');
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove('active');
}

function showInfoModal(title, subtitle, content) {
  const t = document.getElementById('info-title');
  const s = document.getElementById('info-subtitle');
  const c = document.getElementById('info-content');
  if (t) t.textContent = title;
  if (s) s.textContent = subtitle;
  if (c) c.textContent = content;
  showModal('modal-info');
}

function showToast(message) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--primary-cyan)" stroke-width="2">
      <circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>
    </svg>
    <span>${message}</span>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(30px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

/**
 * Handle Global Search logic
 */
function handleSearchInput(query) {
  const resultsContainer = document.getElementById('search-results-container');
  if (!resultsContainer) return;

  const trimmed = query.trim();
  const matches = trimmed
    ? searchViewpoints(trimmed)
    : Object.values(getSectionViewpoints('hostel'));

  if (matches.length === 0) {
    resultsContainer.innerHTML = `<p style="color:var(--text-muted); text-align:center; padding:1.5rem;">No locations found matching "${query}"</p>`;
    return;
  }

  resultsContainer.innerHTML = matches.map(item => `
    <div class="search-item" data-scene="${item.id}" data-section="${item.section}">
      <div class="search-item-info">
        <h5>${item.name}</h5>
        <p>${item.subtitle || item.category || ''}</p>
      </div>
      <span class="search-section-badge ${item.section}">
        ${item.floorLabel || item.category || '360° View'}
      </span>
    </div>
  `).join('');
}

// ============================================================================
// EVENT LISTENERS & KEYBOARD SHORTCUTS
// ============================================================================
function setupEventListeners() {
  // Welcome modal choices
  document.getElementById('btn-choose-campus')?.addEventListener('click', () => {
    closeModal('modal-welcome');
    setExperienceSection('campus');
  });
  document.getElementById('btn-choose-hostel')?.addEventListener('click', () => {
    closeModal('modal-welcome');
    setExperienceSection('hostel');
  });

  // Pending Overlay Buttons
  document.getElementById('btn-pending-explore-hostel')?.addEventListener('click', () => {
    setExperienceSection('hostel');
  });
  document.getElementById('btn-pending-all-campus')?.addEventListener('click', () => {
    showModal('modal-search');
    const input = document.getElementById('global-search-input');
    if (input) {
      input.value = 'Campus';
      handleSearchInput('Campus');
    }
  });

  // Scene click delegation (Quick bar, Search items)
  document.addEventListener('click', (e) => {
    const sceneBtn = e.target.closest('[data-scene]');
    if (sceneBtn && sceneBtn.dataset.scene) {
      const targetScene = sceneBtn.dataset.scene;
      const targetSection = sceneBtn.dataset.section || getSectionForScene(targetScene);
      
      if (targetSection !== currentSection) {
        setExperienceSection(targetSection);
      }
      loadScene(targetScene);

      // If clicked inside search modal, close it
      if (e.target.closest('#modal-search')) {
        closeModal('modal-search');
      }
    }
  });

  document.getElementById('btn-mobile-more')?.addEventListener('click', () => {
    showModal('modal-help');
  });

  // Prefetch scene on hover over any button
  document.addEventListener('pointerover', (e) => {
    const sceneBtn = e.target.closest('[data-scene]');
    if (sceneBtn && sceneBtn.dataset.scene) {
      const targetVp = getViewpoint(sceneBtn.dataset.scene);
      if (targetVp && targetVp.hasImage && targetVp.image && !textureCache.has(targetVp.image)) {
        getOrLoadTexture(targetVp.image);
      }
    }
  });

  // Directional D-Pad buttons: prefetch on hover & instant navigation / smooth turns
  document.querySelectorAll('.dpad-btn').forEach(btn => {
    btn.addEventListener('pointerenter', (e) => {
      const targetId = e.currentTarget.dataset.target;
      if (targetId) {
        const targetVp = getViewpoint(targetId);
        if (targetVp && targetVp.hasImage && targetVp.image && !textureCache.has(targetVp.image)) {
          getOrLoadTexture(targetVp.image);
        }
      }
    });

    btn.addEventListener('click', (e) => {
      const targetId = e.currentTarget.dataset.target;
      const turnDir = e.currentTarget.dataset.turn;
      if (targetId) {
        const currVp = getViewpoint(currentSceneId);
        let heading = null;
        if (currVp && currVp.hotspots) {
          const matchHs = currVp.hotspots.find(h => h.targetScene === targetId);
          if (matchHs && matchHs.targetHeading !== undefined) {
            heading = matchHs.targetHeading;
          }
        }
        loadScene(targetId, heading);
      } else if (turnDir) {
        if (turnDir === 'left') targetLon -= 45;
        if (turnDir === 'right') targetLon += 45;
        if (turnDir === 'back') targetLon += 180;
        if (turnDir === 'forward') targetLat = 0;
      }
    });
  });

  // Search Modal Trigger & Input
  const openSearchModal = () => {
    showModal('modal-search');
    const input = document.getElementById('global-search-input');
    if (input) {
      input.focus();
      handleSearchInput(input.value);
    }
  };

  document.getElementById('btn-search-trigger')?.addEventListener('click', openSearchModal);
  document.getElementById('header-search-capsule')?.addEventListener('click', openSearchModal);
  document.getElementById('sheet-btn-search')?.addEventListener('click', openSearchModal);
  document.getElementById('btn-mobile-drawer')?.addEventListener('click', openSearchModal);
  document.getElementById('sheet-btn-explore')?.addEventListener('click', openSearchModal);
  document.getElementById('place-sheet-info')?.addEventListener('click', openSearchModal);

  document.getElementById('global-search-input')?.addEventListener('input', (e) => {
    handleSearchInput(e.target.value);
  });

  // Google Maps Style Recenter, Full View & True North animation
  document.querySelector('.compass-widget')?.addEventListener('click', reorientToNorth);
  document.getElementById('sheet-btn-north')?.addEventListener('click', reorientToNorth);
  document.getElementById('mobile-btn-compass')?.addEventListener('click', reorientToNorth);
  document.getElementById('sheet-btn-fullview')?.addEventListener('click', resetToFullView);
  document.getElementById('mobile-btn-zoom-reset')?.addEventListener('click', (e) => {
    e.stopPropagation();
    resetToFullView();
  });

  document.getElementById('chip-toggle-minimap')?.addEventListener('click', (e) => {
    const minimap = document.getElementById('minimap-floating-card');
    if (minimap) {
      const shown = minimap.classList.toggle('mobile-visible');
      if (!shown) minimap.classList.remove('expanded');
      e.currentTarget.classList.toggle('active', shown);
    }
  });

  document.getElementById('btn-minimap-expand')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const minimap = document.getElementById('minimap-floating-card');
    if (minimap) {
      const isExpanded = minimap.classList.toggle('expanded');
      e.currentTarget.textContent = isExpanded ? '✕' : '⤢';
      e.currentTarget.title = isExpanded ? 'Collapse Campus Map' : 'Expand Campus Acres Map';
    }
  });

  document.getElementById('chip-snapshot')?.addEventListener('click', captureSnapshot);
  document.getElementById('chip-help')?.addEventListener('click', () => showModal('modal-help'));
  document.getElementById('chip-book')?.addEventListener('click', () => showModal('modal-booking'));
  document.getElementById('btn-help-book')?.addEventListener('click', () => {
    closeModal('modal-help');
    showModal('modal-booking');
  });

  // Double tap to zoom on touch screens (like Google Street View)
  let lastCanvasTapTime = 0;
  const webglCanvasEl = document.getElementById('webgl-canvas');
  webglCanvasEl?.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') {
      const now = performance.now();
      if (now - lastCanvasTapTime < 320) {
        const fullZoomOut = getSystemZoomOutFov();
        if (Math.abs(targetFov - fullZoomOut) < 10) {
          setTargetFov(52, true);
        } else {
          setTargetFov(fullZoomOut, true);
        }
      }
      lastCanvasTapTime = now;
    }
  });

  // Top header action buttons
  document.getElementById('btn-rotate')?.addEventListener('click', (e) => {
    isAutoRotating = !isAutoRotating;
    e.currentTarget.classList.toggle('active', isAutoRotating);
    showToast(isAutoRotating ? 'Auto-rotation Enabled' : 'Auto-rotation Paused');
  });

  document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
    setTargetFov(targetFov * 0.75, true);
  });

  document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
    setTargetFov(targetFov * 1.33, true);
  });

  // Mobile Zoom In & Out Floating Buttons (responsive logarithmic tap + smooth hold)
  const attachHoldZoom = (btnId, factor, holdDelta) => {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    let holdTimer = null;
    let holdInterval = null;
    let heldLong = false;

    const clearHold = () => {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (holdInterval) { clearInterval(holdInterval); holdInterval = null; }
    };

    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      heldLong = false;
      holdTimer = setTimeout(() => {
        heldLong = true;
        holdInterval = setInterval(() => {
          setTargetFov(targetFov + holdDelta, true);
        }, 65);
      }, 360);
    });

    btn.addEventListener('pointerup', clearHold);
    btn.addEventListener('pointercancel', clearHold);
    btn.addEventListener('pointerleave', clearHold);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!heldLong) {
        setTargetFov(targetFov * factor, true);
      }
    });
  };

  attachHoldZoom('mobile-btn-zoom-in', 0.72, -5.5);
  attachHoldZoom('mobile-btn-zoom-out', 1.38, 5.5);

  document.getElementById('btn-snapshot')?.addEventListener('click', captureSnapshot);

  document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
      showToast('Entered Fullscreen VR View');
    } else {
      document.exitFullscreen();
    }
  });

  document.getElementById('btn-book')?.addEventListener('click', () => showModal('modal-booking'));
  document.getElementById('btn-help')?.addEventListener('click', () => showModal('modal-help'));

  // Close modals
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      closeModal(e.currentTarget.dataset.close);
    });
  });

  document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  document.getElementById('form-booking')?.addEventListener('submit', submitBookingAppointment);

  // Keyboard Navigation
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      ['modal-search', 'modal-booking', 'modal-help', 'modal-info', 'modal-welcome'].forEach(closeModal);
      return;
    }

    if (!isTourActive) return;

    // Search shortcut: Ctrl+K or Cmd+K
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      showModal('modal-search');
      document.getElementById('global-search-input')?.focus();
      return;
    }

    // Do not hijack W/A/S/D/+/- while typing in Search or Booking forms or while any modal is open
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
    if (document.querySelector('.modal-backdrop.active')) return;

    // Directional keys for 360 look
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') targetLon -= 12;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') targetLon += 12;
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') targetLat += 8;
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') targetLat -= 8;
    if (e.key === '+' || e.key === '=') setTargetFov(targetFov - 6, true);
    if (e.key === '-') setTargetFov(targetFov + 6, true);
  });
}

// Expose scene navigation helper for testing & external controls

function buildBookingMailtoUrl({ name, email, phone, visitDate }) {
  const subject = `College Tour Appointment - ${name} (${visitDate})`;
  const bodyLines = [
    'Hello GNDECB Visit Coordinator,',
    '',
    'New College Tour appointment request:',
    `Name: ${name}`,
    `Email: ${email}`,
    phone ? `Phone: ${phone}` : null,
    'Tour Preference: College Tour',
    `Preferred Date: ${visitDate}`
  ].filter(Boolean);
  return `mailto:${BOOKING_TARGET_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
}

async function fetchJsonWithTimeout(url, options, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => ({})) : {};
    return { res, data };
  } finally {
    clearTimeout(timer);
  }
}

async function submitBookingAppointment(e) {
  e.preventDefault();

  const name = document.getElementById('booking-name')?.value?.trim() || '';
  const email = document.getElementById('booking-email')?.value?.trim() || '';
  const phone = document.getElementById('booking-phone')?.value?.trim() || '';
  const tourPreference = 'College Tour';
  const visitDate = document.getElementById('booking-date')?.value || '';

  const statusEl = document.getElementById('booking-status');
  const fallbackBtn = document.getElementById('booking-mailto-fallback');
  const submitBtn = document.getElementById('btn-booking-submit');
  const submitSpan = submitBtn?.querySelector('span');
  const setStatus = (type, msg) => {
    if (!statusEl) return;
    statusEl.className = `booking-status visible ${type}`;
    statusEl.textContent = msg;
  };

  if (fallbackBtn) {
    fallbackBtn.href = buildBookingMailtoUrl({ name, email, phone, visitDate });
    fallbackBtn.classList.remove('visible');
  }

  setStatus('info', `Sending College Tour request to ${BOOKING_TARGET_EMAIL}...`);
  if (submitBtn) submitBtn.disabled = true;
  if (submitSpan) submitSpan.textContent = 'Sending Request...';

  try {
    // 1. Web3Forms static client relay (fast, direct to khalsas791@gmail.com when configured)
    if (WEB3FORMS_ACCESS_KEY) {
      const { res, data } = await fetchJsonWithTimeout('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: WEB3FORMS_ACCESS_KEY,
          subject: `New College Tour Booking: ${name} (${visitDate})`,
          from_name: name,
          replyto: email,
          name,
          email,
          phone: phone || 'Not provided',
          tour_preference: tourPreference,
          visit_date: visitDate,
          botcheck: false
        })
      }, 8000);
      if (res.ok && data?.success) {
        setStatus('success', `✅ Appointment emailed to ${BOOKING_TARGET_EMAIL}!`);
        showToast(`✅ College Tour request sent to ${BOOKING_TARGET_EMAIL}`);
        document.getElementById('form-booking')?.reset();
        return;
      }
    }

    // 2. Vercel Serverless Email API (/api/book-visit when deployed with RESEND_API_KEY)
    const isLocalStaticPreview = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    if (!isLocalStaticPreview) {
      try {
        const { res, data } = await fetchJsonWithTimeout('/api/book-visit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ name, email, phone, tourPreference, visitDate })
        }, 3500);
        if (res.ok && data?.ok) {
          setStatus('success', `✅ Appointment emailed to ${BOOKING_TARGET_EMAIL}!`);
          showToast(`✅ College Tour request sent to ${BOOKING_TARGET_EMAIL}`);
          document.getElementById('form-booking')?.reset();
          return;
        }
      } catch {
        // Ignore on static preview hosts without /api serverless runtime
      }
    }

    // 3. FormSubmit AJAX fallback (direct email relay when reachable & activated)
    const { res: fsRes, data: fsData } = await fetchJsonWithTimeout(`https://formsubmit.co/ajax/${BOOKING_TARGET_EMAIL}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        name,
        email,
        phone: phone || 'Not provided',
        tour_preference: tourPreference,
        visit_date: visitDate,
        _subject: `New College Tour Booking: ${name} (${visitDate})`,
        _replyto: email,
        _template: 'table',
        _captcha: 'false'
      })
    }, 5000);

    if (fsRes.ok && (fsData?.success === true || fsData?.success === 'true')) {
      setStatus('success', `✅ Appointment request emailed to ${BOOKING_TARGET_EMAIL}!`);
      showToast(`✅ College Tour request sent to ${BOOKING_TARGET_EMAIL}`);
      document.getElementById('form-booking')?.reset();
      return;
    }

    if (String(fsData?.message || '').toLowerCase().includes('activat')) {
      setStatus('warn', `Activation email sent to ${BOOKING_TARGET_EMAIL}. Click "Activate Form" in Gmail once, or use the direct email button below right now:`);
      fallbackBtn?.classList.add('visible');
      return;
    }

    throw new Error(fsData?.message || 'Email relay unavailable');
  } catch {
    setStatus('warn', `Direct background relay is unavailable here until Web3Forms/Resend is activated. Tap below to send directly to ${BOOKING_TARGET_EMAIL} via your email app:`);
    fallbackBtn?.classList.add('visible');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
    if (submitSpan) submitSpan.textContent = 'Confirm Visit Appointment';
  }
}

// ============================================================================
// PORTAL & TOUR NAVIGATION CONTROLLERS
// ============================================================================

function schedulePortalWarmup() {
  if (warmupScheduled) return;
  const conn = typeof navigator !== 'undefined' ? navigator.connection : null;
  if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') return;
  warmupScheduled = true;

  const runWarmup = () => {
    loadThreeModule().catch(() => {});
    const defaultVp = getViewpoint(currentSceneId);
    if (defaultVp?.hasImage && defaultVp.image) {
      loadDecodedImage(defaultVp.image, 'low').catch(() => {});
    }
  };

  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(runWarmup, { timeout: 2000 });
  } else {
    setTimeout(runWarmup, 1200);
  }
}

/**
 * Switch from Starting Homepage to 360° Tour Viewer
 */
function openTourViewer(targetSceneId = null, section = null) {
  const landingPortal = document.getElementById('landing-portal');
  const tourViewer = document.getElementById('tour-viewer');
  if (!tourViewer) return;

  if (landingPortal) {
    landingPortal.classList.add('hidden');
  }
  tourViewer.classList.remove('hidden');
  isTourActive = true;

  const effectiveSection = targetSceneId ? getSectionForScene(targetSceneId) : section;
  if (effectiveSection && effectiveSection !== currentSection) {
    setExperienceSection(effectiveSection, true);
  }

  const sceneToLoad = targetSceneId || (effectiveSection === 'campus' ? lastVisitedCampusScene : currentSceneId);

  // Always start in crisp full zoom-out view across mobile and desktop
  targetFov = getSystemZoomOutFov();
  fov = targetFov;

  loadScene(sceneToLoad).then(() => {
    if (isTourActive) {
      onWindowResize();
      startRenderLoop();
    }
  });

  // Update hash
  if (targetSceneId) {
    window.location.hash = `#tour/${targetSceneId}`;
  } else {
    window.location.hash = '#tour';
  }
}

/**
 * Return to Starting Homepage from 360° Tour
 */
function openLandingPortal(updateHash = true) {
  const landingPortal = document.getElementById('landing-portal');
  const tourViewer = document.getElementById('tour-viewer');
  if (!landingPortal) return;

  isTourActive = false;
  stopRenderLoop();

  tourViewer?.classList.add('hidden');
  landingPortal.classList.remove('hidden');
  landingPortal.scrollTo({ top: 0, behavior: 'smooth' });
  schedulePortalWarmup();

  if (updateHash) {
    window.location.hash = '#home';
  }
}

/**
 * Check initial URL hash to determine whether to show tour or starting portal
 */
function handleInitialRoute() {
  const hash = window.location.hash;
  if (hash.startsWith('#tour')) {
    const parts = hash.split('/');
    const targetScene = parts[1] || null;
    openTourViewer(targetScene);
  } else {
    openLandingPortal(false);
  }
}

/**
 * Setup event listeners for the starting portal & header navigation
 */
function setupPortalEventListeners() {
  const triggerWarmup = () => schedulePortalWarmup();
  ['btn-nav-start-tour', 'btn-hero-start-nav', 'btn-nav-mobile-pill'].forEach(id => {
    const el = document.getElementById(id);
    el?.addEventListener('pointerenter', triggerWarmup, { once: true, passive: true });
    el?.addEventListener('touchstart', triggerWarmup, { once: true, passive: true });
  });

  // START NAVIGATION buttons
  document.getElementById('btn-nav-start-tour')?.addEventListener('click', () => openTourViewer());
  document.getElementById('btn-hero-start-nav')?.addEventListener('click', () => openTourViewer());
  document.getElementById('btn-nav-mobile-pill')?.addEventListener('click', () => openTourViewer());
  document.getElementById('btn-nav-mobile-menu-start')?.addEventListener('click', () => {
    document.getElementById('nav-links-menu')?.classList.remove('mobile-open');
    openTourViewer();
  });

  // Return to portal button in 360 tour header (desktop & mobile back button)
  document.getElementById('btn-return-portal')?.addEventListener('click', () => openLandingPortal());
  document.getElementById('mobile-btn-back')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openLandingPortal();
  });

  // Brand Logo click in tour header returns to starting portal
  document.getElementById('btn-brand-home')?.addEventListener('click', () => openLandingPortal());

  // Mobile navigation drawer toggle
  const mobileToggle = document.getElementById('btn-nav-mobile-toggle');
  const navMenu = document.getElementById('nav-links-menu');
  if (mobileToggle && navMenu) {
    mobileToggle.addEventListener('click', () => {
      navMenu.classList.toggle('mobile-open');
    });

    navMenu.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        navMenu.classList.remove('mobile-open');
      });
    });
  }

  // Quick jump & scene launch buttons across the starting portal
  document.querySelectorAll('[data-scene]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const targetScene = btn.dataset.scene;
      const targetSection = btn.dataset.section || null;
      if (targetScene) {
        openTourViewer(targetScene, targetSection);
      }
    });
  });

  // Footer scene links
  document.querySelectorAll('.footer-scene-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const targetScene = link.dataset.scene;
      const targetSection = link.dataset.section || null;
      if (targetScene) {
        openTourViewer(targetScene, targetSection);
      }
    });
  });

  // Smooth hashchange handling for browser Back/Forward navigation
  window.addEventListener('hashchange', () => {
    const hash = window.location.hash;
    if (hash.startsWith('#tour')) {
      const parts = hash.split('/');
      const targetScene = parts[1] || null;
      const tourViewer = document.getElementById('tour-viewer');
      if (tourViewer && tourViewer.classList.contains('hidden')) {
        openTourViewer(targetScene);
      } else if (targetScene && targetScene !== currentSceneId) {
        loadScene(targetScene);
      }
    } else if (hash === '#home' || hash === '' || hash.startsWith('#hero') || hash.startsWith('#about') || hash.startsWith('#department') || hash.startsWith('#campus')) {
      const landingPortal = document.getElementById('landing-portal');
      if (landingPortal && landingPortal.classList.contains('hidden')) {
        openLandingPortal(false);
      }
    }
  });
}

// Expose controllers on window for external access
window.openTourViewer = openTourViewer;
window.openLandingPortal = openLandingPortal;

window.loadScene = loadScene;
window.setCameraLook = (lonDeg, latDeg = 0) => {
  targetLon = lonDeg;
  targetLat = latDeg;
};

// Start application
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
