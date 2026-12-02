import streamlit as st
import tensorflow as tf
import numpy as np
from PIL import Image
import os
import gdown

# ── Download model from Google Drive if not present ───────────────────────────
MODEL_PATH = "trained_plant_disease_model.keras"
FILE_ID = "1tNHpUJrtfCe15CkovBOFLIF-PE0n7qSe"

if not os.path.exists(MODEL_PATH):
    with st.spinner("⏳ Loading AI model for the first time... Please wait."):
        url = f"https://drive.google.com/uc?id={FILE_ID}"
        gdown.download(url, MODEL_PATH, quiet=False)

# ── Load model once and cache it ──────────────────────────────────────────────
@st.cache_resource
def load_model():
    return tf.keras.models.load_model(MODEL_PATH)

# ── Prediction function ────────────────────────────────────────────────────────
def model_prediction(test_image):
    model = load_model()
    image = tf.keras.preprocessing.image.load_img(test_image, target_size=(128, 128))
    input_arr = tf.keras.preprocessing.image.img_to_array(image)
    input_arr = np.array([input_arr])
    predictions = model.predict(input_arr)
    return np.argmax(predictions)

# ── Banner Image ───────────────────────────────────────────────────────────────
try:
    img = Image.open("Diseases.png")
    st.image(img, use_column_width=True)
except:
    st.markdown(
        "<h2 style='text-align:center; color:#4CAF50;'>🌿 KissanHelp</h2>",
        unsafe_allow_html=True
    )

# ── App Modes ──────────────────────────────────────────────────────────────────
app_mode = st.selectbox("Select a Page", ["HOME", "DISEASE RECOGNITION"])

# ── HOME PAGE ──────────────────────────────────────────────────────────────────
if app_mode == "HOME":

    st.markdown(
        """
        <h1 style='text-align: center; color: #4CAF50;'>🌿 KissanHelp: Smart Disease Detection</h1>
        <p style='text-align: center; font-size: 18px;'>
        Empowering Farmers with AI-Powered Plant Disease Recognition.<br>
        Upload plant images to detect diseases accurately and access actionable insights.
        </p>
        """,
       
    unsafe_allow_html=True
)

    

    # Features Section
    st.markdown("### Features")
    col1, col2, col3 = st.columns(3)

    with col1:
        st.markdown(
            """
            <div style='background-color:#e8f5e9; padding:20px; border-radius:12px; text-align:center; border:1px solid #c8e6c9;'>
                <div style='font-size:3rem;'>🔬</div>
                <h4 style='color:#2e7d32;'>Disease Detection</h4>
                <p style='color:#555; font-size:14px;'>Identify plant diseases with AI instantly.</p>
            </div>
            """,
            unsafe_allow_html=True,
        )

    with col2:
        st.markdown(
            """
            <div style='background-color:#e8f5e9; padding:20px; border-radius:12px; text-align:center; border:1px solid #c8e6c9;'>
                <div style='font-size:3rem;'>💡</div>
                <h4 style='color:#2e7d32;'>Actionable Insights</h4>
                <p style='color:#555; font-size:14px;'>Get disease details and remedies.</p>
            </div>
            """,
            unsafe_allow_html=True,
        )

    with col3:
        st.markdown(
            """
            <div style='background-color:#e8f5e9; padding:20px; border-radius:12px; text-align:center; border:1px solid #c8e6c9;'>
                <div style='font-size:3rem;'>⚡</div>
                <h4 style='color:#2e7d32;'>Real-Time Results</h4>
                <p style='color:#555; font-size:14px;'>Receive instant predictions.</p>
            </div>
            """,
            unsafe_allow_html=True,
        )

    st.markdown("<br>", unsafe_allow_html=True)

    # How It Works
    st.markdown("### How It Works")
    st.write(
        """
        1. Navigate to the **"Disease Recognition"** page.
        2. Upload an image of the affected plant.
        3. Get instant results along with disease information.
        """
    )

    # Footer
    st.markdown(
        """
        <div style="text-align: center; margin-top: 50px; font-size: 14px; color: #666;">
            <hr style="border: 0.5px solid #ccc; margin-bottom: 16px;">
            <p>🌱 <strong>KissanHelp</strong> — AI-Powered Smart Farming</p>
            <p>Developed by <strong>Kanchan</strong> | Maharaja Agrasen University</p>
            <p>© 2026 KissanHelp. All rights reserved.</p>
        </div>
        """,
        unsafe_allow_html=True,
    )

# ── DISEASE RECOGNITION PAGE ───────────────────────────────────────────────────
elif app_mode == "DISEASE RECOGNITION":

    st.markdown(
        """
        <h2 style='text-align: center; color: #4CAF50;'>🔍 Disease Recognition</h2>
        <p style='text-align: center; color: #555;'>Upload a plant image and let KissanHelp detect the disease instantly.</p>
        """,
        unsafe_allow_html=True,
    )

    test_image = st.file_uploader("Choose an Image of the Plant:")
    if test_image:
        st.image(test_image, use_column_width=True)

        if st.button("Predict"):
            st.snow()
            st.write("Analyzing the image...")
            result_index = model_prediction(test_image)

            # Class Labels
            class_names = [
                'Apple___Apple_scab', 'Apple___Black_rot', 'Apple___Cedar_apple_rust', 'Apple___healthy',
                'Blueberry___healthy', 'Cherry_(including_sour)___Powdery_mildew',
                'Cherry_(including_sour)___healthy', 'Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot',
                'Corn_(maize)___Common_rust_', 'Corn_(maize)___Northern_Leaf_Blight', 'Corn_(maize)___healthy',
                'Grape___Black_rot', 'Grape___Esca_(Black_Measles)', 'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)',
                'Grape___healthy', 'Orange___Haunglongbing_(Citrus_greening)', 'Peach___Bacterial_spot',
                'Peach___healthy', 'Pepper,_bell___Bacterial_spot', 'Pepper,_bell___healthy',
                'Potato___Early_blight', 'Potato___Late_blight', 'Potato___healthy',
                'Raspberry___healthy', 'Soybean___healthy', 'Squash___Powdery_mildew',
                'Strawberry___Leaf_scorch', 'Strawberry___healthy', 'Tomato___Bacterial_spot',
                'Tomato___Early_blight', 'Tomato___Late_blight', 'Tomato___Leaf_Mold',
                'Tomato___Septoria_leaf_spot', 'Tomato___Spider_mites Two-spotted_spider_mite',
                'Tomato___Target_Spot', 'Tomato___Tomato_Yellow_Leaf_Curl_Virus', 'Tomato___Tomato_mosaic_virus',
                'Tomato___healthy'
            ]

            # Disease Information
            disease_info = {
                'Apple___Apple_scab': 'A fungal disease caused by *Venturia inaequalis*, leading to dark, scabby lesions on leaves and fruit.',
                'Apple___Black_rot': 'Caused by the fungus *Botryosphaeria obtusa*, resulting in black, rotten spots on apples.',
                'Apple___Cedar_apple_rust': 'A fungal disease caused by *Gymnosporangium juniperi-virginianae*, leading to yellow-orange spots.',
                'Apple___healthy': 'No diseases detected; the apple plant appears healthy.',
                'Blueberry___healthy': 'No diseases detected; the blueberry plant appears healthy.',
                'Cherry_(including_sour)___Powdery_mildew': 'A fungal disease caused by *Podosphaera clandestina*, leading to white powdery growth.',
                'Cherry_(including_sour)___healthy': 'No diseases detected; the cherry plant appears healthy.',
                'Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot': 'Caused by *Cercospora zeae-maydis*, leading to rectangular gray lesions on maize leaves.',
                'Corn_(maize)___Common_rust_': 'A fungal disease caused by *Puccinia sorghi*, resulting in reddish-brown pustules.',
                'Corn_(maize)___Northern_Leaf_Blight': 'Caused by *Setosphaeria turcica*, leading to cigar-shaped gray-green lesions.',
                'Corn_(maize)___healthy': 'No diseases detected; the corn plant appears healthy.',
                'Grape___Black_rot': 'A fungal disease caused by *Guignardia bidwellii*, leading to black spots on leaves and fruit.',
                'Grape___Esca_(Black_Measles)': 'A complex disease involving multiple fungi, causing dark streaks on wood and black spots.',
                'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)': 'Caused by *Pseudocercospora vitis*, leading to irregular necrotic spots on leaves.',
                'Grape___healthy': 'No diseases detected; the grapevine appears healthy.',
                'Orange___Haunglongbing_(Citrus_greening)': 'A bacterial disease caused by *Candidatus Liberibacter*, leading to yellowing and tree death.',
                'Peach___Bacterial_spot': 'Caused by *Xanthomonas campestris pv. pruni*, leading to water-soaked spots on leaves and fruit.',
                'Peach___healthy': 'No diseases detected; the peach tree appears healthy.',
                'Pepper,_bell___Bacterial_spot': 'Caused by *Xanthomonas campestris pv. vesicatoria*, leading to dark spots on leaves and fruit.',
                'Pepper,_bell___healthy': 'No diseases detected; the bell pepper plant appears healthy.',
                'Potato___Early_blight': 'A fungal disease caused by *Alternaria solani*, leading to concentric ring lesions.',
                'Potato___Late_blight': 'Caused by *Phytophthora infestans*, leading to water-soaked lesions on leaves and tubers.',
                'Potato___healthy': 'No diseases detected; the potato plant appears healthy.',
                'Raspberry___healthy': 'No diseases detected; the raspberry plant appears healthy.',
                'Soybean___healthy': 'No diseases detected; the soybean plant appears healthy.',
                'Squash___Powdery_mildew': 'A fungal disease caused by *Podosphaera xanthii*, leading to white powdery growth.',
                'Strawberry___Leaf_scorch': 'Caused by *Diplocarpon earlianum*, leading to dark purple spots on leaves.',
                'Strawberry___healthy': 'No diseases detected; the strawberry plant appears healthy.',
                'Tomato___Bacterial_spot': 'Caused by *Xanthomonas campestris pv. vesicatoria*, leading to water-soaked spots.',
                'Tomato___Early_blight': 'A fungal disease caused by *Alternaria solani*, leading to concentric ring lesions.',
                'Tomato___Late_blight': 'Caused by *Phytophthora infestans*, leading to large water-soaked lesions.',
                'Tomato___Leaf_Mold': 'A fungal disease caused by *Passalora fulva*, leading to yellow spots on leaves.',
                'Tomato___Septoria_leaf_spot': 'Caused by *Septoria lycopersici*, leading to small circular spots with gray centers.',
                'Tomato___Spider_mites Two-spotted_spider_mite': 'Infestation by *Tetranychus urticae*, leading to stippling and bronzing of leaves.',
                'Tomato___Target_Spot': 'Caused by *Corynespora cassiicola*, leading to dark concentric lesions.',
                'Tomato___Tomato_Yellow_Leaf_Curl_Virus': 'A viral disease transmitted by whiteflies, causing yellowing and curling of leaves.',
                'Tomato___Tomato_mosaic_virus': 'A viral disease causing mottling, yellowing, and distortion of leaves.',
                'Tomato___healthy': 'No diseases detected; the tomato plant appears healthy.'
            }

            predicted_class = class_names[result_index]
            st.success(f"✅ KissanHelp predicts this as **{predicted_class}**.")

            with st.expander(f"ℹ️ About {predicted_class}"):
                if predicted_class in disease_info:
                    st.markdown(f"**Description:** {disease_info[predicted_class]}")
                    st.markdown(
                        f"[🔗 Learn more about {predicted_class}](https://example.com/{predicted_class.replace(' ', '_')})"
                    )
                else:
                    st.warning("No additional information available for this prediction.")

    # Footer
    st.markdown(
        """
        <div style="text-align: center; margin-top: 50px; font-size: 14px; color: #666;">
            <hr style="border: 0.5px solid #ccc; margin-bottom: 16px;">
            <p>🌱 <strong>KissanHelp</strong> — AI-Powered Smart Farming</p>
            <p>Developed by <strong>Kanchan</strong> | Maharaja Agrasen University</p>
            <p>© 2026 KissanHelp. All rights reserved.</p>
        </div>
        """,
        unsafe_allow_html=True,
    )
    