import pandas as pd

# Load market prices from CSV
def load_market_prices():
    csv_path = os.path.join(os.path.dirname(__file__), '../market_prices.csv')
    df = pd.read_csv(csv_path)
    prices = {}
    for _, row in df.iterrows():
        prices[row['crop'].lower()] = {
            "price": row['price'],
            "trend": row['trend'],
            "market": row['market']
        }
    return prices

market_prices = load_market_prices()
@app.route('/market')
def market_page():
    return send_from_directory(os.path.dirname(__file__), 'market.html')

@app.route('/api/market_prices')
def get_market_prices():
    try:
        csv_path = os.path.join(os.path.dirname(__file__), 'market_prices.csv')
        df = pd.read_csv(csv_path)
        data = df.to_dict(orient='records')
        return jsonify(data)
    except Exception as e:
        return jsonify({'error': str(e)}), 500