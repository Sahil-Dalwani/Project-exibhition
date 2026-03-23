// Configuration - Move this to environment variables in production
const DEEPSEEK_API_KEY = "sk-834b4b97423f48aab26b6a153eb8e3d4"; // Replace with valid key
const DEEPSEEK_API_URL = "https://api.deepseek.com/v1/chat/completions";
const STORAGE_KEY = "healthdash_readings";
const AUTH_KEY = "healthdash_auth";
const DIABETES_MODEL_KEY = "healthdash_diabetes_model";
const API_BASE_URL = "http://localhost:5000"; // Change if deployed elsewhere

// Initialize the application
function initApp() {
  // Check authentication
  if (!checkAuth()) {
    window.location.href = "login.html";
    return;
  }
  
  // Load data and render UI
  loadData();
  setupEventListeners();
  refreshAll();
  
  // Initialize diabetes prediction
  initDiabetesPrediction();
}

// Authentication functions
function checkAuth() {
  try {
    const authStr = localStorage.getItem(AUTH_KEY);
    if (!authStr) return false;
    
    const auth = JSON.parse(authStr);
    
    // Check if auth exists and hasn't expired
    if (auth && auth.isLoggedIn && auth.expiry > Date.now()) {
      return true;
    }
    
    // Clear expired auth
    localStorage.removeItem(AUTH_KEY);
    return false;
  } catch (error) {
    console.error('Auth check error:', error);
    return false;
  }
}

function logout() {
  localStorage.removeItem(AUTH_KEY);
  localStorage.removeItem(STORAGE_KEY); // Optional: clear data on logout
  window.location.href = 'login.html';
}

// Data management
function loadData() {
  const data = JSON.parse(localStorage.getItem(STORAGE_KEY)) || { readings: [] };
  // Migrate old data format if needed
  if (Array.isArray(data)) {
    window.store = { readings: data };
    saveData();
  } else {
    window.store = data;
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(window.store));
}

// Date utilities
function toISODate(date) {
  return date.toISOString().split("T")[0];
}

function formatDateDisplay(isoDate) {
  const date = new Date(isoDate);
  return date.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

// Calendar functionality
const today = new Date();
let selectedDateISO = toISODate(today);
let calYear = today.getFullYear();
let calMonth = today.getMonth();

function renderCalendar() {
  const daysGrid = document.getElementById("daysGrid");
  const monthLabel = document.getElementById("monthLabel");
  
  if (!daysGrid || !monthLabel) return;
  
  daysGrid.innerHTML = "";
  const first = new Date(calYear, calMonth, 1);
  const startDay = first.getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  
  monthLabel.textContent = first.toLocaleString(undefined, { month: "long", year: "numeric" });

  // Create empty cells for days before the first day of the month
  for (let i = 0; i < startDay; i++) {
    daysGrid.appendChild(document.createElement("div"));
  }

  // Create cells for each day of the month
  for (let d = 1; d <= daysInMonth; d++) {
    const isoDate = toISODate(new Date(calYear, calMonth, d));
    const btn = document.createElement("button");
    btn.textContent = d;
    btn.className = "day";
    
    // Check if this day has data
    const hasData = window.store.readings.some(r => r.dateISO === isoDate);
    if (hasData) {
      btn.classList.add("has-data");
    }
    
    // Highlight selected day
    if (isoDate === selectedDateISO) {
      btn.classList.add("selected");
    }
    
    btn.onclick = () => {
      selectedDateISO = isoDate;
      refreshAll();
    };
    
    daysGrid.appendChild(btn);
  }
}

// Reading management
function addReading(value, time, dateISO = selectedDateISO) {
  if (!value || !time) return false;
  
  window.store.readings.push({
    dateISO,
    time,
    value: Number(value),
    id: Date.now() // Add unique ID for easier management
  });
  
  saveData();
  refreshAll();
  return true;
}

function getReadingsForDate(dateISO) {
  return window.store.readings.filter(r => r.dateISO === dateISO);
}

function getReadingsForMonth(month) {
  return window.store.readings.filter(r => r.dateISO.startsWith(month));
}

// Statistics calculation
function calculateStats() {
  const dailyReadings = getReadingsForDate(selectedDateISO);
  const month = selectedDateISO.slice(0, 7);
  const monthReadings = getReadingsForMonth(month);
  
  const dailyAvg = dailyReadings.length ? 
    Math.round(dailyReadings.reduce((a, r) => a + r.value, 0) / dailyReadings.length) : 
    "—";
  
  const monthAvg = monthReadings.length ? 
    Math.round(monthReadings.reduce((a, r) => a + r.value, 0) / monthReadings.length) : 
    "—";
  
  return {
    dailyAvg,
    monthAvg,
    entryCount: window.store.readings.length,
    dailyReadings
  };
}

// UI rendering functions
function renderStats() {
  const stats = calculateStats();
  
  document.getElementById("dailyAvg").textContent = stats.dailyAvg;
  document.getElementById("monthAvg").textContent = stats.monthAvg;
  document.getElementById("entryCount").textContent = stats.entryCount;
  
  const list = document.getElementById("entriesList");
  if (stats.dailyReadings.length) {
    list.innerHTML = stats.dailyReadings
      .sort((a, b) => a.time.localeCompare(b.time))
      .map(e => `<div>${e.time} — ${e.value} mg/dL <button class="btn-secondary" data-id="${e.id}" onclick="deleteReading(${e.id})">Delete</button></div>`)
      .join("");
  } else {
    list.innerHTML = "No entries for " + formatDateDisplay(selectedDateISO);
  }
}

function renderChart() {
  const month = selectedDateISO.slice(0, 7);
  const byDay = {};
  
  getReadingsForMonth(month).forEach(r => {
    if (!byDay[r.dateISO]) byDay[r.dateISO] = [];
    byDay[r.dateISO].push(r.value);
  });
  
  const labels = Object.keys(byDay).sort();
  const data = labels.map(d => {
    const values = byDay[d];
    return Math.round(values.reduce((a, v) => a + v, 0) / values.length);
  });
  
  const ctx = document.getElementById("monthChart");
  if (!ctx) return;
  
  if (window.chartInstance) {
    window.chartInstance.destroy();
  }
  
  // Only create chart if we have data
  if (labels.length > 0) {
    window.chartInstance = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: "Daily Average (mg/dL)",
          data,
          borderColor: "#6ee7b7",
          backgroundColor: "rgba(110, 231, 183, 0.1)",
          tension: 0.3,
          fill: true
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          title: {
            display: true,
            text: `Blood Sugar Trends for ${new Date(month).toLocaleString('default', { month: 'long', year: 'numeric' })}`,
            color: "#e6eef8"
          },
          legend: {
            labels: {
              color: "#e6eef8"
            }
          }
        },
        scales: {
          y: {
            beginAtZero: false,
            grid: {
              color: "rgba(255, 255, 255, 0.1)"
            },
            ticks: {
              color: "#e6eef8"
            }
          },
          x: {
            grid: {
              color: "rgba(255, 255, 255, 0.1)"
            },
            ticks: {
              color: "#e6eef8"
            }
          }
        }
      }
    });
  } else {
    ctx.getContext('2d').clearRect(0, 0, ctx.width, ctx.height);
    const noDataText = "No data available for this month";
    const textX = ctx.width / 2;
    const textY = ctx.height / 2;
    const context = ctx.getContext('2d');
    context.font = "16px Arial";
    context.textAlign = "center";
    context.fillStyle = "#94a3b8";
    context.fillText(noDataText, textX, textY);
  }
}

// Enhanced DeepSeek API Integration with better error handling
async function queryDeepSeek(prompt) {
  console.log("Attempting to query DeepSeek API...");
  
  // Check if API key is set
  if (!DEEPSEEK_API_KEY || DEEPSEEK_API_KEY === "YOUR_ACTUAL_API_KEY_HERE") {
    console.warn("DeepSeek API key not configured");
    return null;
  }
  
  try {
    console.log("Making request to:", DEEPSEEK_API_URL);
    console.log("Request payload:", {
      model: "deepseek-chat",
      messages: [
        {
          role: "system",
          content: "You are a helpful health assistant. Provide accurate, concise medical information. Always recommend consulting a healthcare professional for serious concerns."
        },
        {
          role: "user",
          content: prompt
        }
      ],
      max_tokens: 500,
      temperature: 0.7
    });
    
    const response = await fetch(DEEPSEEK_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${DEEPSEEK_API_KEY}`
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        messages: [
          {
            role: "system",
            content: "You are a helpful health assistant. Provide accurate, concise medical information. Always recommend consulting a healthcare professional for serious concerns."
          },
          {
            role: "user",
            content: prompt
          }
        ],
        max_tokens: 500,
        temperature: 0.7
      })
    });
    
    console.log("Response status:", response.status);
    console.log("Response headers:", response.headers);
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error(`API error ${response.status}:`, errorText);
      throw new Error(`API error: ${response.status} - ${errorText}`);
    }
    
    const data = await response.json();
    console.log("API response data:", data);
    
    if (data.choices && data.choices.length > 0 && data.choices[0].message) {
      return data.choices[0].message.content;
    } else {
      console.error("Unexpected API response format:", data);
      return null;
    }
  } catch (error) {
    console.error("Error querying DeepSeek:", error);
    return null;
  }
}

// Enhanced function with fallback and better error handling
async function getHealthResponse(query) {
  console.log("Getting health response for query:", query);
  
  // Try to get response from DeepSeek API
  try {
    const apiResponse = await queryDeepSeek(query);
    
    if (apiResponse) {
      console.log("Successfully got API response");
      return apiResponse;
    }
  } catch (error) {
    console.error("API request failed:", error);
  }
  
  // Fallback to local responses if API is unavailable
  console.log("API unavailable, using fallback responses");
  return getFallbackResponse(query);
}

// Enhanced local fallback responses
function getFallbackResponse(input) {
  input = input.toLowerCase().trim();
  
  console.log("Using fallback for input:", input);
  
  if (input.includes("flu") || input.includes("influenza")) {
    return "Influenza (flu) symptoms often include fever, chills, cough, sore throat, runny nose, muscle aches, and fatigue. Rest and hydration are important. Consider antiviral medications if diagnosed early. Consult a doctor if symptoms are severe or if you're in a high-risk group.";
  } 
  if (input.includes("cough")) {
    return "Coughs can be caused by various factors including infections, allergies, or irritants. A dry cough might indicate viral infection, while a productive cough could suggest bacterial infection. If a cough persists for more than a week or is accompanied by fever, difficulty breathing, or chest pain, seek medical attention.";
  }
  if (input.includes("cold")) {
    return "Common cold symptoms include runny nose, sneezing, sore throat, and coughing. Most colds resolve on their own within 7-10 days. Rest, fluids, and over-the-counter remedies can help manage symptoms. See a doctor if symptoms worsen or last more than 10 days.";
  }
  if (input.includes("diabetes") || input.includes("blood sugar") || input.includes("glucose")) {
    return "Diabetes management includes monitoring blood sugar levels, eating a healthy diet, getting regular physical activity, and possibly taking medication as prescribed by your doctor. Target blood sugar levels are typically 80-130 mg/dL before meals and less than 180 mg/dL after meals for adults with diabetes.";
  }
  if (input.includes("fever")) {
    return "Fever is often a sign of infection. Normal body temperature is around 98.6°F (37°C). Rest, hydration, and fever reducers like acetaminophen or ibuprofen can help. Seek immediate medical care if fever is very high (over 103°F/39.4°C), persistent (more than 3 days), or accompanied by severe symptoms.";
  }
  if (input.includes("headache")) {
    return "Headaches can result from stress, dehydration, eye strain, lack of sleep, or other causes. Tension headaches are most common. Hydration, rest, and over-the-counter pain relievers may help. Consult a doctor for severe, sudden, or persistent headaches, especially with other symptoms.";
  }
  if (input.includes("hello") || input.includes("hi") || input.includes("hey") || input.includes("help")) {
    return "Hello! I'm here to help with health-related questions. You can ask me about symptoms, conditions, or general health advice. I can also help interpret your blood sugar readings if you'd like.";
  }
  if (input.includes("test") || input.includes("working")) {
    return "Yes, I'm working! The chat system is functioning properly. You can ask me about health topics, and I'll do my best to provide helpful information.";
  }
  
  // Generic response for unrecognized queries
  return "I understand you're asking about a health-related topic. While I can provide general health information, I recommend consulting with a healthcare professional for specific medical concerns. Could you please rephrase your question or be more specific about what you'd like to know?";
}

// Enhanced chat functionality with better error handling
function addMessage(text, sender) {
  const messagesEl = document.getElementById("messages");
  if (!messagesEl) {
    console.error("Messages element not found");
    return;
  }
  
  const div = document.createElement("div");
  div.className = `msg ${sender}`;
  div.textContent = text;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  
  console.log(`Added ${sender} message:`, text);
}

function addThinkingMessage() {
  const messagesEl = document.getElementById("messages");
  if (!messagesEl) return null;
  
  const div = document.createElement("div");
  div.className = "msg thinking";
  div.innerHTML = '<span class="spinner"></span> Thinking...';
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  
  return div;
}

function removeThinkingMessage(thinkingElement) {
  if (thinkingElement && thinkingElement.parentNode) {
    thinkingElement.parentNode.removeChild(thinkingElement);
  }
}

async function handleChatQuery(query) {
  console.log("Handling chat query:", query);
  
  if (!query || query.trim() === "") {
    console.log("Empty query, ignoring");
    return;
  }
  
  addMessage(query, "user");
  
  const thinkingElement = addThinkingMessage();
  
  try {
    // Get health context from user data
    const todayReadings = getReadingsForDate(selectedDateISO);
    const context = todayReadings.length > 0 ? 
      `Today's blood sugar readings: ${todayReadings.map(r => `${r.time}: ${r.value} mg/dL`).join(', ')}. ` : 
      "No blood sugar readings for today. ";
    
    const enhancedQuery = `${context}User question: ${query}`;
    
    console.log("Enhanced query:", enhancedQuery);
    
    const response = await getHealthResponse(enhancedQuery);
    removeThinkingMessage(thinkingElement);
    
    if (response) {
      addMessage(response, "bot");
    } else {
      addMessage("I'm having trouble processing your request right now. Please try again in a moment.", "bot");
    }
  } catch (error) {
    console.error("Chat error:", error);
    removeThinkingMessage(thinkingElement);
    addMessage("Sorry, I encountered an error processing your request. Please try again.", "bot");
  }
}

// FAQ functionality
function setupFAQ() {
  const faqQuestions = document.querySelectorAll(".faq .q");
  faqQuestions.forEach(q => {
    q.addEventListener("click", () => {
      const answer = q.nextElementSibling;
      q.classList.toggle("active");
      
      if (answer.style.display === "block") {
        answer.style.display = "none";
      } else {
        // Close any other open answers
        document.querySelectorAll(".faq .a").forEach(a => {
          if (a !== answer) {
            a.style.display = "none";
            a.previousElementSibling.classList.remove("active");
          }
        });
        
        answer.style.display = "block";
      }
    });
  });
}

// Delete reading functionality
function deleteReading(id) {
  if (confirm("Are you sure you want to delete this reading?")) {
    window.store.readings = window.store.readings.filter(r => r.id !== id);
    saveData();
    refreshAll();
  }
}

// Diabetes prediction functions
function initDiabetesPrediction() {
  setupPredictionForm();
}

// Setup prediction form handler
function setupPredictionForm() {
  const form = document.getElementById("predictionForm");
  const resultDiv = document.getElementById("predictionResult");
  
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      
      // Get form values
      const formData = {
        pregnancies: parseFloat(document.getElementById("pregnancies").value),
        glucose: parseFloat(document.getElementById("glucose").value),
        bloodPressure: parseFloat(document.getElementById("bloodPressure").value),
        skinThickness: parseFloat(document.getElementById("skinThickness").value),
        insulin: parseFloat(document.getElementById("insulin").value),
        bmi: parseFloat(document.getElementById("bmi").value),
        pedigree: parseFloat(document.getElementById("pedigree").value),
        age: parseFloat(document.getElementById("age").value)
      };
      
      // Show loading state
      resultDiv.innerHTML = "<div class='thinking'><span class='spinner'></span> Analyzing...</div>";
      resultDiv.style.display = "block";
      
      try {
        // Make API request
        const response = await fetch(`${API_BASE_URL}/predict`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(formData)
        });
        
        if (!response.ok) {
          throw new Error(`API error: ${response.status}`);
        }
        
        const result = await response.json();
        
        // Display result
        let riskLevel, advice, color;
        
        if (result.risk_level === "High") {
          riskLevel = "High Risk";
          advice = "You have a high risk of diabetes. Please consult a healthcare provider for proper evaluation and guidance.";
          color = "var(--danger)";
        } else if (result.risk_level === "Moderate") {
          riskLevel = "Moderate Risk";
          advice = "You have a moderate risk of diabetes. Consider consulting a healthcare provider and monitoring your sugar levels regularly.";
          color = "orange";
        } else {
          riskLevel = "Low Risk";
          advice = "Your diabetes risk appears to be low. Maintain a healthy lifestyle with regular exercise and a balanced diet.";
          color = "var(--success)";
        }
        
        resultDiv.innerHTML = `
          <h4>Prediction Result: ${riskLevel}</h4>
          <p>Estimated probability: ${result.probability}%</p>
          <p>${advice}</p>
          <p><em>Note: This is a predictive model based on historical data and should not replace professional medical advice.</em></p>
        `;
        
        // Style based on risk level
        resultDiv.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
        resultDiv.style.borderLeft = `4px solid ${color}`;
        
      } catch (error) {
        console.error("Prediction error:", error);
        resultDiv.innerHTML = "<p>Error making prediction. Please try again later.</p>";
        resultDiv.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
        resultDiv.style.borderLeft = "4px solid var(--danger)";
      }
    };
  }
}

// Event listeners setup
function setupEventListeners() {
  // Calendar navigation
  const prevMonthBtn = document.getElementById("prevMonth");
  const nextMonthBtn = document.getElementById("nextMonth");
  
  if (prevMonthBtn) {
    prevMonthBtn.onclick = () => {
      calMonth--;
      if (calMonth < 0) {
        calMonth = 11;
        calYear--;
      }
      renderCalendar();
    };
  }
  
  if (nextMonthBtn) {
    nextMonthBtn.onclick = () => {
      calMonth++;
      if (calMonth > 11) {
        calMonth = 0;
        calYear++;
      }
      renderCalendar();
    };
  }
  
  // Quick add form
  const quickForm = document.getElementById("quickForm");
  if (quickForm) {
    quickForm.onsubmit = (e) => {
      e.preventDefault();
      const value = document.getElementById("quickValue").value;
      const time = document.getElementById("quickTime").value;
      
      if (addReading(value, time)) {
        quickForm.reset();
      }
    };
  }
  
  // Use current time button
  const useTodayBtn = document.getElementById("useToday");
  if (useTodayBtn) {
    useTodayBtn.onclick = () => {
      document.getElementById("quickTime").value = new Date().toTimeString().slice(0, 5);
    };
  }
  
  // Chat form
  const chatInput = document.getElementById("chatInput");
  const sendBtn = document.getElementById("sendBtn");
  
  if (sendBtn && chatInput) {
    sendBtn.onclick = (e) => {
      e.preventDefault();
      const query = chatInput.value.trim();
      
      if (query) {
        handleChatQuery(query);
        chatInput.value = "";
      }
    };
    
    chatInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const query = chatInput.value.trim();
        
        if (query) {
          handleChatQuery(query);
          chatInput.value = "";
        }
      }
    });
  }
  
  // Logout button
  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.onclick = logout;
  }
  
  // FAQ setup
  setupFAQ();
  
  // Prediction form
  setupPredictionForm();
}

// Refresh all UI components
function refreshAll() {
  renderCalendar();
  renderStats();
  renderChart();
}

// Initialize the application when DOM is loaded
document.addEventListener("DOMContentLoaded", () => {
  console.log("DOM loaded, initializing app...");
  initApp();
});